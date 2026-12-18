"use client";

import React, { useEffect, useRef, useState, use, useCallback } from "react";
import Link from "next/link";
import { io, Socket } from "socket.io-client";
import {
  Camera,
  Mic,
  Monitor,
  Wifi,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Clock,
  Flag,
  ChevronLeft,
  ChevronRight,
  Send,
  ShieldCheck,
  Maximize2,
} from "lucide-react";
import { Badge, Button, Card, Input, Textarea } from "@/components/ui/primitives";
import { ProtectedPrompt } from "@/components/protected-prompt";
import { collectDeviceInformation, collectExtendedSystemInfo, VisionProctorEngine } from "@/lib/proctoring-client";
import { formatDuration } from "@/lib/utils";

type CheckStatus = "PASSED" | "FAILED" | "PERMISSION_REQUIRED";

interface SystemCheckItem {
  id: string;
  label: string;
  status: CheckStatus;
  detail: string;
  mandatory: boolean;
}

interface Question {
  id: string;
  type: "MCQ" | "MULTI_SELECT" | "NUMERICAL" | "DESCRIPTIVE" | "CODE";
  prompt: string;
  imageUrl?: string | null;
  codeLanguage?: string;
  codeStarter?: string;
  marks: number;
  negativeMarks: number;
  options: { id: string; label: string; imageUrl?: string | null }[];
}

interface AnswerState {
  selectedOptionIds: string[];
  numericalAnswer: string;
  textAnswer: string;
  codeAnswer: string;
  isMarkedForReview: boolean;
}

export default function StudentExamPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: examinationId } = use(params);

  const [phase, setPhase] = useState<"LOADING" | "PRECHECK" | "EXAM" | "SUBMITTED">("LOADING");
  const [examTitle, setExamTitle] = useState("");
  const [examCode, setExamCode] = useState("");
  const [instructions, setInstructions] = useState("");
  const [requireWebcam, setRequireWebcam] = useState(true);
  const [requireMic, setRequireMic] = useState(true);
  const [requireScreen, setRequireScreen] = useState(true);
  const [requireFullscreen, setRequireFullscreen] = useState(true);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [answers, setAnswers] = useState<Record<string, AnswerState>>({});
  const [currentIdx, setCurrentIdx] = useState(0);
  const [remainingSeconds, setRemainingSeconds] = useState(3600);
  const [consentChecked, setConsentChecked] = useState(false);

  const [studentName, setStudentName] = useState("Student");
  const [studentCode, setStudentCode] = useState("");
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [studentExamId, setStudentExamId] = useState<string | null>(null);

  const [checks, setChecks] = useState<SystemCheckItem[]>([]);
  const [submissionResult, setSubmissionResult] = useState<{
    score: number;
    totalMarks: number;
    percentage: number;
  } | null>(null);

  // Media & Proctoring refs
  const webcamStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const videoPreviewRef = useRef<HTMLVideoElement | null>(null);
  const screenPreviewRef = useRef<HTMLVideoElement | null>(null);
  const screenSnapshotRef = useRef<string | null>(null);
  const awayStartedAtRef = useRef<number | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const visionRef = useRef<VisionProctorEngine | null>(null);
  const riskScoreRef = useRef<number>(0);
  const latestEventRef = useRef<string>("Monitoring active");
  const startTimestampRef = useRef<number>(Date.now());
  const examEndTimeMsRef = useRef<number>(Date.now() + 3600 * 1000);
  const peerRef = useRef<RTCPeerConnection | null>(null);

  const [webcamActive, setWebcamActive] = useState(false);
  const [micActive, setMicActive] = useState(false);
  const [screenActive, setScreenActive] = useState(false);
  const [online, setOnline] = useState(true);
  const [savingIndicator, setSavingIndicator] = useState("");
  const [lockoutReason, setLockoutReason] = useState<string | null>(null);
  const [tabViolationCount, setTabViolationCount] = useState(0);
  const [maxTabViolations, setMaxTabViolations] = useState(5);
  const [awaySnapshotSec, setAwaySnapshotSec] = useState(25);
  const [proctorWarning, setProctorWarning] = useState<string | null>(null);
  const [codeOutput, setCodeOutput] = useState<string>("");

  // Load exam & student metadata
  useEffect(() => {
    Promise.all([fetch("/api/auth/me").then((r) => r.json()), fetch(`/api/student/exams/${examinationId}`).then((r) => r.json())])
      .then(([meData, examData]) => {
        if (meData?.user) {
          setStudentName(meData.user.name);
          setStudentCode(meData.user.student?.studentCode || "");
        }
        if (examData?.studentExam) {
          const se = examData.studentExam;
          const ex = se.examination;
          setStudentExamId(se.id);
          setExamTitle(ex.title);
          setExamCode(ex.code);
          setInstructions(ex.instructions);
          setRequireWebcam(ex.requireWebcam);
          setRequireMic(ex.requireMicrophone);
          setRequireScreen(ex.requireScreenShare);
          setRequireFullscreen(ex.requireFullscreen);
          setMaxTabViolations(ex.maxTabViolations ?? 5);
          setAwaySnapshotSec(ex.awaySnapshotSeconds ?? 25);
          setQuestions(ex.questions || []);
          const rem = examData.remainingSeconds ?? ex.durationMinutes * 60;
          setRemainingSeconds(rem);
          examEndTimeMsRef.current = Date.now() + rem * 1000;

          // Hydrate saved answers
          const hydrated: Record<string, AnswerState> = {};
          for (const q of ex.questions || []) {
            const saved = se.answers?.find((a: { questionId: string }) => a.questionId === q.id);
            hydrated[q.id] = {
              selectedOptionIds: saved?.selectedOptionIds ? JSON.parse(saved.selectedOptionIds) : [],
              numericalAnswer: saved?.numericalAnswer !== null && saved?.numericalAnswer !== undefined ? String(saved.numericalAnswer) : "",
              textAnswer: saved?.textAnswer || "",
              codeAnswer: saved?.codeAnswer || q.codeStarter || "",
              isMarkedForReview: Boolean(saved?.isMarkedForReview),
            };
          }
          setAnswers(hydrated);

          if (["SUBMITTED", "AUTO_SUBMITTED", "EVALUATED"].includes(se.status)) {
            setSubmissionResult({
              score: se.score ?? 0,
              totalMarks: se.totalMarks ?? ex.totalMarks,
              percentage: se.percentage ?? 0,
            });
            setPhase("SUBMITTED");
          } else {
            setPhase("PRECHECK");
          }
        }
      })
      .catch(() => {});
  }, [examinationId]);

  // Run automated 9-point system check
  const runSystemChecks = useCallback(async () => {
    const devInfo = collectDeviceInformation();
    const hasMediaDevices = Boolean(navigator.mediaDevices?.getUserMedia);
    const hasDisplayMedia = Boolean(navigator.mediaDevices?.getDisplayMedia);
    const isOnline = navigator.onLine;

    const initial: SystemCheckItem[] = [
      { id: "internet", label: "Internet Connectivity", status: isOnline ? "PASSED" : "FAILED", detail: isOnline ? "Connected" : "Offline", mandatory: true },
      { id: "browser", label: "Browser Compatibility", status: hasMediaDevices ? "PASSED" : "FAILED", detail: `${devInfo.browserName} ${devInfo.browserVersion}`, mandatory: true },
      { id: "device", label: "Device Compatibility", status: "PASSED", detail: `${devInfo.deviceType} (${devInfo.osName}, ${devInfo.screenResolution})`, mandatory: true },
      { id: "cam_avail", label: "Camera Availability & Permission", status: "PERMISSION_REQUIRED", detail: "Click Grant Camera & Mic", mandatory: requireWebcam },
      { id: "mic_avail", label: "Microphone Availability & Permission", status: "PERMISSION_REQUIRED", detail: "Click Grant Camera & Mic", mandatory: requireMic },
      { id: "cam_func", label: "Webcam Functionality", status: webcamActive ? "PASSED" : "PERMISSION_REQUIRED", detail: webcamActive ? "Video stream active" : "Pending stream", mandatory: requireWebcam },
      { id: "mic_func", label: "Microphone Functionality", status: micActive ? "PASSED" : "PERMISSION_REQUIRED", detail: micActive ? "Audio input active" : "Pending stream", mandatory: requireMic },
      { id: "scr_avail", label: "Screen-Sharing Availability & Permission", status: hasDisplayMedia ? (screenActive ? "PASSED" : "PERMISSION_REQUIRED") : "FAILED", detail: screenActive ? "Entire screen shared" : "Click Share Entire Screen", mandatory: requireScreen },
      { id: "scr_func", label: "Screen-Sharing Functionality", status: screenActive ? "PASSED" : "PERMISSION_REQUIRED", detail: screenActive ? "Active capture stream" : "Pending capture", mandatory: requireScreen },
    ];

    if (webcamActive) {
      initial[3].status = "PASSED";
      initial[3].detail = "Permission granted";
    }
    if (micActive) {
      initial[4].status = "PASSED";
      initial[4].detail = "Permission granted";
    }
    setChecks(initial);
  }, [requireWebcam, requireMic, requireScreen, webcamActive, micActive, screenActive]);

  useEffect(() => {
    if (phase === "PRECHECK") {
      runSystemChecks();
    }
  }, [phase, runSystemChecks]);

  async function requestCameraAndMic() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      webcamStreamRef.current = stream;
      setWebcamActive(stream.getVideoTracks().length > 0);
      setMicActive(stream.getAudioTracks().length > 0);
    } catch {
      alert("Could not access camera/microphone. Please allow browser permissions.");
    }
  }

  async function requestScreenShare() {
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { displaySurface: "monitor" } as MediaTrackConstraints,
        audio: false,
      });
      screenStreamRef.current = stream;
      setScreenActive(true);
    } catch {
      alert("Screen sharing permission is required to proceed.");
    }
  }

  const logProctoringEvent = useCallback(
    async (
      eventType: string,
      category: string,
      severity: string,
      description: string,
      confidence = 0.85
    ) => {
      if (!sessionId) return;
      latestEventRef.current = description;

      try {
        const res = await fetch("/api/proctoring/event", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            examSessionId: sessionId,
            eventType,
            category,
            severity,
            description,
            confidence,
          }),
        });
        if (res.ok) {
          const d = await res.json();
          riskScoreRef.current = d.riskScore ?? riskScoreRef.current;
        }
      } catch {
        // ignore network hiccup
      }

      socketRef.current?.emit("proctoring:event", {
        sessionId,
        studentName,
        studentCode,
        examTitle,
        eventType,
        severity,
        description,
        riskScore: riskScoreRef.current,
        timestamp: new Date().toISOString(),
      });
    },
    [sessionId, studentName, studentCode, examTitle]
  );

  const handleSubmitExam = useCallback(
    async (autoSubmitted = false) => {
      const res = await fetch(`/api/student/exams/${examinationId}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ autoSubmitted }),
      });
      if (res.ok) {
        const d = await res.json();
        setSubmissionResult({
          score: d.studentExam.score ?? 0,
          totalMarks: d.studentExam.totalMarks ?? 0,
          percentage: d.studentExam.percentage ?? 0,
        });
      }

      if (sessionId) {
        socketRef.current?.emit("student:session-ended", { sessionId, studentName });
      }
      webcamStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      socketRef.current?.disconnect();
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }
      setPhase("SUBMITTED");
    },
    [examinationId, sessionId, studentName]
  );

  async function handleStartExam() {
    if (!consentChecked) return;
    const deviceInfo = await collectExtendedSystemInfo();
    const res = await fetch(`/api/student/exams/${examinationId}/start`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ consentGiven: true, deviceInfo }),
    });
    if (!res.ok) return;
    const d = await res.json();
    setSessionId(d.sessionId);
    setStudentExamId(d.studentExaminationId);
    startTimestampRef.current = Date.now();
    setPhase("EXAM");

    if (requireFullscreen && document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen().catch(() => {});
    }
  }

  // Bind webcam stream + Socket.IO + AI Proctoring loops during EXAM phase
  useEffect(() => {
    if (phase !== "EXAM" || !sessionId || !studentExamId) return;

    if (videoPreviewRef.current && webcamStreamRef.current) {
      videoPreviewRef.current.srcObject = webcamStreamRef.current;
    }
    if (screenPreviewRef.current && screenStreamRef.current) {
      screenPreviewRef.current.srcObject = screenStreamRef.current;
    }

    const socket = io({ path: "/socket.io" });
    socketRef.current = socket;
    socket.on("connect", () => {
      socket.emit("student:join-session", {
        sessionId,
        studentExaminationId: studentExamId,
        studentName,
        studentCode,
        examTitle,
        totalQuestions: questions.length,
      });
    });

    socket.on("proctor:warning", (payload: { message: string }) => {
      if (payload?.message) setProctorWarning(payload.message);
    });

    socket.on("webrtc:request", async () => {
      try {
        peerRef.current?.close();
        const pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
        peerRef.current = pc;
        const stream = webcamStreamRef.current;
        if (stream) {
          stream.getTracks().forEach((track) => pc.addTrack(track, stream));
        }
        pc.onicecandidate = (ev) => {
          if (ev.candidate) {
            socket.emit("webrtc:ice", { sessionId, candidate: ev.candidate, target: "admin" });
          }
        };
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        socket.emit("webrtc:offer", { sessionId, offer });
      } catch {
        // ignore WebRTC error
      }
    });

    socket.on("webrtc:answer", async (data: { sessionId: string; answer: RTCSessionDescriptionInit }) => {
      if (data.sessionId === sessionId && peerRef.current) {
        await peerRef.current.setRemoteDescription(new RTCSessionDescription(data.answer)).catch(() => {});
      }
    });

    socket.on("webrtc:ice", async (data: { sessionId: string; candidate: RTCIceCandidateInit; target: string }) => {
      if (data.sessionId === sessionId && data.target === "student" && peerRef.current && data.candidate) {
        await peerRef.current.addIceCandidate(new RTCIceCandidate(data.candidate)).catch(() => {});
      }
    });

    // Initialize AI Vision Engine
    const vision = new VisionProctorEngine();
    visionRef.current = vision;
    vision.init();

    const captureScreenSnapshot = (reason: string) => {
      setTimeout(() => {
        const video = screenPreviewRef.current;
        if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return;

        // Preserve native screen resolution (capped at 1920px wide) so text is crisp and readable
        const maxWidth = 1920;
        const scale = video.videoWidth > maxWidth ? maxWidth / video.videoWidth : 1;
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(video.videoWidth * scale);
        canvas.height = Math.round(video.videoHeight * scale);
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

        const dataUrl = canvas.toDataURL("image/jpeg", 0.92);
        screenSnapshotRef.current = dataUrl;
        fetch("/api/proctoring/recording", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            examSessionId: sessionId,
            type: "SNAPSHOT",
            dataUrl,
            mimeType: "image/jpeg",
            reason,
          }),
        }).catch(() => {});
      }, 350);
    };

    // Browser & Environment listeners (Tab Lock + Periodic Away Snapshots + Configurable Auto-Submit)
    const MAX_TAB_VIOLATIONS = maxTabViolations;
    const AWAY_SNAP_MS = awaySnapshotSec * 1000;
    let lastViolationAt = 0;
    let lastAwaySnapAt = 0;
    let violationCountLocal = 0;

    const registerViolation = (reason: string, eventType: string, description: string) => {
      const now = Date.now();
      if (!awayStartedAtRef.current) {
        awayStartedAtRef.current = now;
      }
      if (now - lastViolationAt > 1500) {
        lastViolationAt = now;
        violationCountLocal += 1;
        setTabViolationCount(violationCountLocal);
        lastAwaySnapAt = now;
        captureScreenSnapshot(eventType);
      }

      setLockoutReason(reason);
      logProctoringEvent(eventType, "BROWSER", "HIGH", description, 0.97);

      if (violationCountLocal >= MAX_TAB_VIOLATIONS) {
        logProctoringEvent(
          "AUTO_SUBMIT_VIOLATION_LIMIT",
          "SYSTEM",
          "CRITICAL",
          `Examination auto-submitted after reaching ${MAX_TAB_VIOLATIONS} tab/window violations.`,
          1.0
        );
        handleSubmitExam(true);
      }
    };

    const onVisibility = () => {
      if (document.hidden) {
        registerViolation(
          "You switched to another browser tab or minimized the exam window. A shared-screen snapshot was captured for administrator review.",
          "TAB_SWITCH",
          "Student switched browser tab or minimized window; screen snapshot captured."
        );
      } else if (awayStartedAtRef.current) {
        const awaySec = ((Date.now() - awayStartedAtRef.current) / 1000).toFixed(1);
        awayStartedAtRef.current = null;
        logProctoringEvent("TAB_RETURN", "BROWSER", "INFO", `Student returned to examination tab after ${awaySec}s.`, 1.0);
      }
    };
    const onBlur = () => {
      registerViolation(
        "Examination window lost focus. Switching windows or applications is prohibited during the exam.",
        "WINDOW_BLUR",
        "Examination browser window lost focus; screen snapshot captured."
      );
    };
    const onFocus = () => {
      if (awayStartedAtRef.current && !document.hidden) {
        const awaySec = ((Date.now() - awayStartedAtRef.current) / 1000).toFixed(1);
        awayStartedAtRef.current = null;
        logProctoringEvent("TAB_RETURN", "BROWSER", "INFO", `Student returned focus to examination window after ${awaySec}s.`, 1.0);
      }
    };

    // Every 25s while student stays on another tab/window, capture another shared-screen snapshot
    const awayMonitorTimer = setInterval(() => {
      if (awayStartedAtRef.current && (document.hidden || !document.hasFocus())) {
        const now = Date.now();
        if (now - lastAwaySnapAt >= AWAY_SNAP_MS) {
          lastAwaySnapAt = now;
          const totalAway = Math.round((now - awayStartedAtRef.current) / 1000);
          captureScreenSnapshot("PROLONGED_TAB_AWAY");
          logProctoringEvent(
            "PROLONGED_TAB_AWAY",
            "BROWSER",
            "HIGH",
            `Student remained away on another tab/window (${totalAway}s elapsed); periodic screen snapshot captured.`,
            0.98
          );
        }
      }
    }, 5000);
    const onFullscreen = () => {
      if (requireFullscreen && !document.fullscreenElement) {
        setLockoutReason("Full-screen mode was exited. You must remain in full-screen mode to continue the examination.");
        logProctoringEvent("FULLSCREEN_EXIT", "BROWSER", "MEDIUM", "Student exited full-screen examination mode.", 1.0);
      }
    };
    const onOffline = () => {
      setOnline(false);
      logProctoringEvent("NETWORK_DISCONNECT", "NETWORK", "HIGH", "Internet connection interrupted.", 1.0);
    };
    const onOnline = async () => {
      setOnline(true);
      try {
        const key = `proctoros_offline_queue_${examinationId}`;
        const raw = localStorage.getItem(key);
        if (raw) {
          const queued: Record<string, AnswerState> = JSON.parse(raw);
          for (const [qId, ans] of Object.entries(queued)) {
            await fetch(`/api/student/exams/${examinationId}/answer`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ questionId: qId, ...ans }),
            });
          }
          localStorage.removeItem(key);
          setSavingIndicator("Offline answers synced");
          setTimeout(() => setSavingIndicator(""), 2000);
        }
      } catch {
        // ignore sync error
      }
    };
    const onClipboard = (e: ClipboardEvent) => {
      e.preventDefault();
      logProctoringEvent("CLIPBOARD_ATTEMPT", "BROWSER", "MEDIUM", `Blocked ${e.type} attempt during examination.`, 0.98);
    };
    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toUpperCase();
      if (
        key === "F12" ||
        key === "PRINTSCREEN" ||
        (e.ctrlKey && ["T", "N", "W", "TAB"].includes(key)) ||
        (e.ctrlKey && e.shiftKey && ["I", "J", "C", "N", "T"].includes(key))
      ) {
        e.preventDefault();
        logProctoringEvent("RESTRICTED_SHORTCUT", "BROWSER", "MEDIUM", `Blocked restricted shortcut: ${e.ctrlKey ? "Ctrl+" : ""}${key}`, 0.95);
      }
    };
    const onResize = () => {
      const widthDiff = window.outerWidth - window.innerWidth;
      const heightDiff = window.outerHeight - window.innerHeight;
      if (widthDiff > 120 || heightDiff > 160) {
        logProctoringEvent(
          "SIDEPANEL_OR_DEVTOOLS_DETECTED",
          "BROWSER",
          "HIGH",
          `Large outer-to-inner window delta detected (${widthDiff}x${heightDiff}px), indicating docked Side Panel or DevTools.`,
          0.88
        );
      }
    };

    // Anti-Automation & Anti-Extension Guard: block & log synthetic (isTrusted === false) events
    const onUntrustedEvent = (e: Event) => {
      if (!e.isTrusted) {
        e.preventDefault();
        e.stopPropagation();
        logProctoringEvent(
          "SYNTHETIC_INPUT_DETECTED",
          "BROWSER",
          "CRITICAL",
          `Blocked untrusted synthetic '${e.type}' event (isTrusted=false), consistent with automated extension input.`,
          0.99
        );
      }
    };

    // Anti-Extension DOM Injection Guard
    const domObserver = new MutationObserver((mutations) => {
      for (const m of mutations) {
        for (const node of Array.from(m.addedNodes)) {
          if (!(node instanceof HTMLElement)) continue;
          const idOrClass = `${node.id || ""} ${typeof node.className === "string" ? node.className : ""}`.toLowerCase();
          const isExtensionHint =
            idOrClass.includes("sst-") ||
            idOrClass.includes("copilot") ||
            idOrClass.includes("extension") ||
            (node.tagName === "IFRAME" && !node.getAttribute("src")?.startsWith("/")) ||
            (node.style?.position === "fixed" && Number(node.style?.zIndex || 0) > 9999);
          if (isExtensionHint) {
            node.remove();
            logProctoringEvent(
              "EXTENSION_DOM_INJECTION",
              "BROWSER",
              "HIGH",
              `Removed unauthorized injected DOM element (<${node.tagName.toLowerCase()}>).`,
              0.92
            );
          }
        }
      }
    });
    domObserver.observe(document.documentElement, { childList: true, subtree: true });

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    document.addEventListener("fullscreenchange", onFullscreen);
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    document.addEventListener("copy", onClipboard);
    document.addEventListener("cut", onClipboard);
    document.addEventListener("paste", onClipboard);
    document.addEventListener("contextmenu", onContextMenu);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onResize);
    window.addEventListener("click", onUntrustedEvent, true);
    window.addEventListener("mousedown", onUntrustedEvent, true);
    window.addEventListener("keydown", onUntrustedEvent, true);
    window.addEventListener("input", onUntrustedEvent, true);

    // Screen share stop detection
    const screenTrack = screenStreamRef.current?.getVideoTracks()[0];
    if (screenTrack) {
      screenTrack.onended = () => {
        setScreenActive(false);
        logProctoringEvent("SCREEN_SHARE_STOPPED", "SCREEN", "HIGH", "Entire-screen sharing was stopped by user.", 1.0);
      };
    }

    // Audio activity monitor
    let audioCtx: AudioContext | null = null;
    let audioTimer: ReturnType<typeof setInterval> | null = null;
    if (webcamStreamRef.current && webcamStreamRef.current.getAudioTracks().length > 0) {
      try {
        audioCtx = new AudioContext();
        const src = audioCtx.createMediaStreamSource(webcamStreamRef.current);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        const dataArray = new Uint8Array(analyser.frequencyBinCount);
        let consecutiveLoud = 0;

        audioTimer = setInterval(() => {
          analyser.getByteFrequencyData(dataArray);
          const avg = dataArray.reduce((a, b) => a + b, 0) / dataArray.length;
          if (avg > 45) {
            consecutiveLoud++;
            if (consecutiveLoud >= 3) {
              consecutiveLoud = 0;
              logProctoringEvent("AUDIO_SPIKE", "MICROPHONE", "LOW", "Sustained elevated audio activity detected.", 0.78);
            }
          } else {
            consecutiveLoud = 0;
          }
        }, 2000);
      } catch {
        // ignore audio context restriction
      }
    }

    // Vision + Heartbeat loop every 4 seconds
    let absentStreak = 0;
    const heartbeatTimer = setInterval(() => {
      let snapshotDataUrl: string | undefined;
      if (videoPreviewRef.current && visionRef.current) {
        const res = visionRef.current.analyzeFrame(videoPreviewRef.current);
        snapshotDataUrl = visionRef.current.captureSnapshot(videoPreviewRef.current) || undefined;

        if (res.cameraObstructed) {
          logProctoringEvent("CAMERA_OBSTRUCTION", "WEBCAM", "HIGH", "Webcam feed appears obstructed or dark.", 0.9);
        } else if (res.faceCount === 0) {
          absentStreak++;
          if (absentStreak >= 2) {
            absentStreak = 0;
            logProctoringEvent("FACE_ABSENT", "WEBCAM", "MEDIUM", "No face detected in webcam frame for prolonged period.", res.confidence);
          }
        } else {
          absentStreak = 0;
          if (res.faceCount > 1) {
            logProctoringEvent("MULTIPLE_FACES", "WEBCAM", "HIGH", `${res.faceCount} faces detected in webcam frame.`, res.confidence);
          }
          if (res.headAway) {
            logProctoringEvent("HEAD_POSE_AWAY", "WEBCAM", "LOW", "Student head pose oriented away from screen.", res.confidence);
          }
        }

        if (res.detectedObjects.length > 0) {
          logProctoringEvent(
            "OBJECT_DETECTED",
            "WEBCAM",
            "HIGH",
            `Potentially unauthorized object detected: ${res.detectedObjects.join(", ")}.`,
            0.75
          );
        }
      }

      const answeredCount = Object.values(answers).filter(
        (a) => a.selectedOptionIds.length > 0 || a.numericalAnswer !== "" || a.textAnswer.trim() !== ""
      ).length;

      const heartbeatPayload = {
        sessionId,
        studentExaminationId: studentExamId,
        studentName,
        studentCode,
        examTitle,
        webcamActive,
        micActive,
        screenShareActive: screenActive,
        connectionStatus: navigator.onLine ? "ONLINE" : "DISCONNECTED",
        answeredCount,
        totalQuestions: questions.length,
        riskScore: riskScoreRef.current,
        latestEvent: latestEventRef.current,
        durationSeconds: Math.floor((Date.now() - startTimestampRef.current) / 1000),
        snapshotDataUrl,
        screenSnapshotDataUrl: screenSnapshotRef.current,
        tabViolationCount,
      };

      if (socket.connected) {
        socket.emit("student:heartbeat", heartbeatPayload);
      } else {
        fetch("/api/proctoring/heartbeat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(heartbeatPayload),
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => {
            if (d?.warning?.message) setProctorWarning(d.warning.message);
          })
          .catch(() => {});
      }
    }, 4000);

    return () => {
      clearInterval(heartbeatTimer);
      clearInterval(awayMonitorTimer);
      peerRef.current?.close();
      if (audioTimer) clearInterval(audioTimer);
      audioCtx?.close().catch(() => {});
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("fullscreenchange", onFullscreen);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
      document.removeEventListener("copy", onClipboard);
      document.removeEventListener("cut", onClipboard);
      document.removeEventListener("paste", onClipboard);
      document.removeEventListener("contextmenu", onContextMenu);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("click", onUntrustedEvent, true);
      window.removeEventListener("mousedown", onUntrustedEvent, true);
      window.removeEventListener("keydown", onUntrustedEvent, true);
      window.removeEventListener("input", onUntrustedEvent, true);
      domObserver.disconnect();
    };
  }, [phase, sessionId, studentExamId, studentName, studentCode, examTitle, questions.length, requireFullscreen, webcamActive, micActive, screenActive, answers, logProctoringEvent]);

  // Wall-clock accurate Countdown Timer & Auto-submit
  useEffect(() => {
    if (phase !== "EXAM") return;
    const timer = setInterval(() => {
      const rem = Math.max(0, Math.floor((examEndTimeMsRef.current - Date.now()) / 1000));
      setRemainingSeconds(rem);
      if (rem <= 0) {
        clearInterval(timer);
        handleSubmitExam(true);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [phase, handleSubmitExam]);

  async function saveAnswer(questionId: string, updated: AnswerState) {
    const prevAnswer = answers[questionId];
    if (prevAnswer) {
      const textDelta = (updated.textAnswer?.length || 0) - (prevAnswer.textAnswer?.length || 0);
      const codeDelta = (updated.codeAnswer?.length || 0) - (prevAnswer.codeAnswer?.length || 0);
      if (textDelta > 40 || codeDelta > 40) {
        logProctoringEvent(
          "BULK_TEXT_INJECTION",
          "BROWSER",
          "HIGH",
          `Sudden bulk text/code insertion detected (+${Math.max(textDelta, codeDelta)} chars in a single event).`,
          0.95
        );
      }
    }
    setAnswers((prev) => ({ ...prev, [questionId]: updated }));
    setSavingIndicator("Saving...");
    try {
      const res = await fetch(`/api/student/exams/${examinationId}/answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          questionId,
          selectedOptionIds: updated.selectedOptionIds,
          numericalAnswer: updated.numericalAnswer,
          textAnswer: updated.textAnswer,
          codeAnswer: updated.codeAnswer,
          isMarkedForReview: updated.isMarkedForReview,
        }),
      });
      if (!res.ok) throw new Error("Save failed");
      setSavingIndicator("Saved");
      setTimeout(() => setSavingIndicator(""), 1500);
    } catch {
      const key = `proctoros_offline_queue_${examinationId}`;
      const existing = JSON.parse(localStorage.getItem(key) || "{}");
      existing[questionId] = updated;
      localStorage.setItem(key, JSON.stringify(existing));
      setSavingIndicator("Queued offline");
    }
  }

  function runSampleCode(code: string) {
    const logs: string[] = [];
    const fakeConsole = {
      log: (...args: unknown[]) => logs.push(args.map((a) => String(a)).join(" ")),
      error: (...args: unknown[]) => logs.push(`ERROR: ${args.map((a) => String(a)).join(" ")}`),
    };
    try {
      const cleaned = code.replace(/export\s+/g, "").replace(/:\s*(number|string|boolean|any|void|\{[^}]*\})/g, "");
      const fn = new Function("console", `"use strict";\n${cleaned}`);
      const res = fn(fakeConsole);
      if (res !== undefined) logs.push(`Return: ${JSON.stringify(res)}`);
      setCodeOutput(logs.length > 0 ? logs.join("\n") : "Executed successfully (no console output).");
    } catch (err) {
      setCodeOutput(`Runtime Error: ${(err as Error).message}`);
    }
  }

  if (phase === "LOADING") {
    return <div className="flex min-h-screen items-center justify-center text-sm">Preparing examination...</div>;
  }

  if (phase === "SUBMITTED") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--background)] p-6">
        <Card className="max-w-md w-full p-8 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-semibold">Examination Submitted</h1>
          <p className="text-xs text-[var(--muted-foreground)]">
            Your responses and session telemetry for <strong>{examTitle}</strong> have been securely recorded.
          </p>
          {submissionResult && (
            <div className="rounded-lg border border-[var(--border)] bg-[var(--muted)]/40 p-4">
              <div className="text-xs text-[var(--muted-foreground)]">Auto-Graded Score</div>
              <div className="mt-1 text-2xl font-bold text-emerald-400">
                {submissionResult.score} / {submissionResult.totalMarks} ({submissionResult.percentage}%)
              </div>
              <p className="mt-1 text-[11px] text-[var(--muted-foreground)]">
                Descriptive and code questions are subject to instructor evaluation.
              </p>
            </div>
          )}
          <Link href="/student" className="block">
            <Button className="w-full">Return to Student Dashboard</Button>
          </Link>
        </Card>
      </div>
    );
  }

  if (phase === "PRECHECK") {
    const mandatoryPassed = checks
      .filter((c) => c.mandatory)
      .every((c) => c.status === "PASSED");

    return (
      <div className="min-h-screen bg-[var(--background)] px-6 py-10">
        <div className="mx-auto max-w-3xl space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <Badge variant="info">{examCode}</Badge>
              <h1 className="mt-2 text-2xl font-bold tracking-tight">{examTitle}</h1>
              <p className="text-xs text-[var(--muted-foreground)]">
                Pre-Examination System Check &amp; Monitoring Consent
              </p>
            </div>
            <Link href="/student" className="text-xs text-[var(--muted-foreground)] hover:underline">
              Back to Dashboard
            </Link>
          </div>

          {/* 9-Point Checklist */}
          <Card className="p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-semibold">Automated System &amp; Permission Checklist</h2>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={requestCameraAndMic}>
                  <Camera className="h-3.5 w-3.5" /> Grant Camera &amp; Mic
                </Button>
                <Button size="sm" variant="outline" onClick={requestScreenShare}>
                  <Monitor className="h-3.5 w-3.5" /> Share Entire Screen
                </Button>
              </div>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2">
              {checks.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between rounded-lg border border-[var(--border)] p-3 text-xs"
                >
                  <div>
                    <div className="font-medium">{c.label}</div>
                    <div className="text-[11px] text-[var(--muted-foreground)]">{c.detail}</div>
                  </div>
                  {c.status === "PASSED" ? (
                    <Badge variant="success">
                      <CheckCircle2 className="h-3 w-3" /> Passed
                    </Badge>
                  ) : c.status === "FAILED" ? (
                    <Badge variant="danger">
                      <XCircle className="h-3 w-3" /> Failed
                    </Badge>
                  ) : (
                    <Badge variant="warning">
                      <AlertCircle className="h-3 w-3" /> Permission Required
                    </Badge>
                  )}
                </div>
              ))}
            </div>
          </Card>

          {/* Privacy & Consent */}
          <Card className="p-6 space-y-4">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <ShieldCheck className="h-4 w-4 text-indigo-400" /> Data Collection &amp; Privacy Notice
            </h2>
            <p className="text-xs leading-relaxed text-[var(--muted-foreground)]">
              During this examination, ProctorOS monitors your webcam feed (for face presence, head orientation,
              and unauthorized objects), microphone audio levels, entire-screen sharing status, browser focus/tab
              events, and standard technical environment metadata (browser, OS, screen resolution, and IP address).
              We never access private files or unshared applications. Automated AI flags are preliminary indicators
              only and are always reviewed by a human administrator.
            </p>
            <div className="rounded-lg bg-[var(--muted)]/50 p-3 text-xs whitespace-pre-line">
              {instructions}
            </div>
            <label className="flex items-start gap-2.5 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={consentChecked}
                onChange={(e) => setConsentChecked(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                I have read and understood the privacy notice, and I explicitly consent to proctoring monitoring
                for the duration of this examination.
              </span>
            </label>
            <div className="flex items-center justify-end gap-3 pt-2">
              <Button
                size="lg"
                disabled={!consentChecked || !mandatoryPassed}
                onClick={handleStartExam}
              >
                Start Proctored Examination
              </Button>
            </div>
          </Card>
        </div>
      </div>
    );
  }

  // ACTIVE EXAM INTERFACE
  const q = questions[currentIdx];
  const currentAnswer = q ? answers[q.id] : undefined;

  return (
    <div className="flex min-h-screen flex-col bg-[var(--background)] text-[var(--foreground)]">
      {/* Top Examination Bar */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-[var(--border)] bg-[var(--card)] px-6">
        <div className="flex items-center gap-3">
          <Badge variant="info">{examCode}</Badge>
          <span className="text-sm font-semibold truncate max-w-xs sm:max-w-md">{examTitle}</span>
          {savingIndicator && (
            <span className="text-[11px] text-emerald-400">{savingIndicator}</span>
          )}
        </div>

        <div className="flex items-center gap-4">
          <div className="hidden sm:flex items-center gap-2 text-xs">
            <Badge variant={webcamActive ? "success" : "danger"}>
              <Camera className="h-3 w-3" /> Cam
            </Badge>
            <Badge variant={micActive ? "success" : "danger"}>
              <Mic className="h-3 w-3" /> Mic
            </Badge>
            <Badge variant={screenActive ? "success" : "warning"}>
              <Monitor className="h-3 w-3" /> Screen
            </Badge>
            <Badge variant={online ? "success" : "danger"}>
              <Wifi className="h-3 w-3" /> {online ? "Online" : "Offline"}
            </Badge>
          </div>

          <div
            className={`flex items-center gap-1.5 rounded-lg border px-3 py-1 font-mono text-sm font-bold ${
              remainingSeconds < 300
                ? "border-red-500/40 bg-red-500/10 text-red-400"
                : "border-[var(--border)] bg-[var(--muted)]"
            }`}
          >
            <Clock className="h-4 w-4" />
            {formatDuration(remainingSeconds)}
          </div>

          <Button
            size="sm"
            variant="danger"
            onClick={() => {
              if (confirm("Submit your examination now? You cannot change answers after submission.")) {
                handleSubmitExam(false);
              }
            }}
          >
            <Send className="h-3.5 w-3.5" /> Submit
          </Button>
        </div>
      </header>

      {/* Main Split View */}
      <div className="mx-auto grid w-full max-w-7xl flex-1 gap-6 p-6 lg:grid-cols-4">
        {/* Question Workspace */}
        <div className="lg:col-span-3 space-y-5">
          {q && (
            <Card className="p-6 space-y-5">
              <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold">
                    Question {currentIdx + 1} of {questions.length}
                  </span>
                  <Badge variant="outline">{q.type}</Badge>
                </div>
                <div className="flex items-center gap-3 text-xs">
                  <span className="text-[var(--muted-foreground)]">
                    +{q.marks} marks {q.negativeMarks > 0 ? `/ -${q.negativeMarks}` : ""}
                  </span>
                  <Button
                    size="sm"
                    variant={currentAnswer?.isMarkedForReview ? "primary" : "outline"}
                    onClick={() =>
                      currentAnswer &&
                      saveAnswer(q.id, {
                        ...currentAnswer,
                        isMarkedForReview: !currentAnswer.isMarkedForReview,
                      })
                    }
                  >
                    <Flag className="h-3.5 w-3.5" />
                    {currentAnswer?.isMarkedForReview ? "Marked for Review" : "Mark for Review"}
                  </Button>
                </div>
              </div>

              <ProtectedPrompt text={q.prompt} imageUrl={q.imageUrl} />

              {/* MCQ */}
              {q.type === "MCQ" && (
                <div className="space-y-2.5">
                  {q.options.map((opt) => {
                    const checked = currentAnswer?.selectedOptionIds.includes(opt.id) ?? false;
                    return (
                      <label
                        key={opt.id}
                        className={`flex items-center gap-3 rounded-lg border p-3.5 text-sm cursor-pointer select-none transition ${
                          checked
                            ? "border-indigo-500 bg-indigo-500/10"
                            : "border-[var(--border)] hover:bg-[var(--muted)]/40"
                        }`}
                      >
                        <input
                          type="radio"
                          name={`q-${q.id}`}
                          checked={checked}
                          onChange={() =>
                            currentAnswer &&
                            saveAnswer(q.id, { ...currentAnswer, selectedOptionIds: [opt.id] })
                          }
                        />
                        <div className="space-y-2">
                          <span>{opt.label}</span>
                          {opt.imageUrl && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={opt.imageUrl}
                              alt={opt.label || "Option diagram"}
                              draggable={false}
                              onError={(e) => {
                                (e.currentTarget as HTMLImageElement).style.display = "none";
                              }}
                              className="max-h-40 w-auto rounded-md border border-[var(--border)] bg-white p-1 object-contain"
                            />
                          )}
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}

              {/* MULTI_SELECT */}
              {q.type === "MULTI_SELECT" && (
                <div className="space-y-2.5">
                  {q.options.map((opt) => {
                    const checked = currentAnswer?.selectedOptionIds.includes(opt.id) ?? false;
                    return (
                      <label
                        key={opt.id}
                        className={`flex items-center gap-3 rounded-lg border p-3.5 text-sm cursor-pointer select-none transition ${
                          checked
                            ? "border-indigo-500 bg-indigo-500/10"
                            : "border-[var(--border)] hover:bg-[var(--muted)]/40"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            if (!currentAnswer) return;
                            const next = checked
                              ? currentAnswer.selectedOptionIds.filter((x) => x !== opt.id)
                              : [...currentAnswer.selectedOptionIds, opt.id];
                            saveAnswer(q.id, { ...currentAnswer, selectedOptionIds: next });
                          }}
                        />
                        <div className="space-y-2">
                          <span>{opt.label}</span>
                          {opt.imageUrl && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={opt.imageUrl}
                              alt={opt.label || "Option diagram"}
                              draggable={false}
                              onError={(e) => {
                                (e.currentTarget as HTMLImageElement).style.display = "none";
                              }}
                              className="max-h-40 w-auto rounded-md border border-[var(--border)] bg-white p-1 object-contain"
                            />
                          )}
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}

              {/* NUMERICAL */}
              {q.type === "NUMERICAL" && (
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[var(--muted-foreground)]">
                    Enter Numerical Answer
                  </label>
                  <Input
                    type="number"
                    step="any"
                    value={currentAnswer?.numericalAnswer || ""}
                    onChange={(e) =>
                      currentAnswer &&
                      saveAnswer(q.id, { ...currentAnswer, numericalAnswer: e.target.value })
                    }
                    placeholder="e.g., 4"
                    className="max-w-xs font-mono"
                  />
                </div>
              )}

              {/* DESCRIPTIVE */}
              {q.type === "DESCRIPTIVE" && (
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[var(--muted-foreground)]">
                    Written Response
                  </label>
                  <Textarea
                    rows={8}
                    value={currentAnswer?.textAnswer || ""}
                    onChange={(e) =>
                      currentAnswer &&
                      saveAnswer(q.id, { ...currentAnswer, textAnswer: e.target.value })
                    }
                    placeholder="Write your detailed explanation here..."
                  />
                </div>
              )}

              {/* CODE */}
              {q.type === "CODE" && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-[var(--muted-foreground)]">
                    <span>Code Editor ({q.codeLanguage || "typescript"})</span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => runSampleCode(currentAnswer?.codeAnswer || "")}
                    >
                      Run Code (JS/TS Sandbox)
                    </Button>
                  </div>
                  <Textarea
                    rows={12}
                    value={currentAnswer?.codeAnswer || ""}
                    onChange={(e) =>
                      currentAnswer &&
                      saveAnswer(q.id, { ...currentAnswer, codeAnswer: e.target.value })
                    }
                    className="font-mono text-xs bg-zinc-950 text-zinc-100"
                  />
                  {codeOutput && (
                    <pre className="rounded-lg border border-[var(--border)] bg-zinc-900 p-3 font-mono text-[11px] text-emerald-400 whitespace-pre-wrap">
                      {codeOutput}
                    </pre>
                  )}
                </div>
              )}

              {/* Prev / Next Navigation */}
              <div className="flex items-center justify-between border-t border-[var(--border)] pt-4">
                <Button
                  variant="outline"
                  disabled={currentIdx === 0}
                  onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                >
                  <ChevronLeft className="h-4 w-4" /> Previous
                </Button>
                <Button
                  variant="outline"
                  disabled={currentIdx === questions.length - 1}
                  onClick={() => setCurrentIdx((i) => Math.min(questions.length - 1, i + 1))}
                >
                  Next <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </Card>
          )}
        </div>

        {/* Right Sidebar: Webcam Preview & Question Navigator */}
        <div className="space-y-4">
          <Card className="overflow-hidden">
            <div className="relative h-40 w-full bg-zinc-950">
              <video
                ref={videoPreviewRef}
                autoPlay
                muted
                playsInline
                className="h-full w-full object-cover"
              />
              <video
                ref={screenPreviewRef}
                autoPlay
                muted
                playsInline
                className="pointer-events-none fixed -left-[9999px] top-0 h-px w-px opacity-0"
              />
              <div className="absolute left-2 top-2 flex items-center gap-1.5 rounded bg-black/70 px-2 py-0.5 text-[10px] text-emerald-400">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                Proctoring Active
              </div>
            </div>
            <div className="p-3 flex items-center justify-between text-[11px] text-[var(--muted-foreground)]">
              <span>{studentName}</span>
              <button
                type="button"
                onClick={() => document.documentElement.requestFullscreen?.()}
                className="inline-flex items-center gap-1 text-indigo-400 hover:underline cursor-pointer"
              >
                <Maximize2 className="h-3 w-3" /> Fullscreen
              </button>
            </div>
          </Card>

          {lockoutReason && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-6 backdrop-blur-md">
              <Card className="max-w-md w-full border-red-500/50 p-6 text-center space-y-4">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-500/20 text-red-400">
                  <AlertCircle className="h-6 w-6" />
                </div>
                <h2 className="text-lg font-bold text-red-400">Tab / Window Lockout Triggered</h2>
                <p className="text-xs text-[var(--muted-foreground)]">{lockoutReason}</p>
                <div className="rounded-lg bg-red-500/10 p-2.5 text-xs font-medium text-red-300">
                  Recorded Focus / Tab Violations: {tabViolationCount} / {maxTabViolations} (Auto-submits at{" "}
                  {maxTabViolations})
                </div>
                <Button
                  className="w-full"
                  onClick={() => {
                    if (requireFullscreen && !document.fullscreenElement) {
                      document.documentElement.requestFullscreen?.().catch(() => {});
                    }
                    setLockoutReason(null);
                  }}
                >
                  Return to Full-Screen Exam
                </Button>
              </Card>
            </div>
          )}

          {proctorWarning && (
            <div className="fixed bottom-5 right-5 z-50 max-w-sm rounded-xl border border-amber-500/50 bg-zinc-950 p-4 shadow-xl text-xs space-y-2">
              <div className="flex items-center justify-between text-amber-400 font-semibold">
                <span>Live Proctor Warning</span>
                <button onClick={() => setProctorWarning(null)} className="text-zinc-400 hover:text-white cursor-pointer">
                  Dismiss
                </button>
              </div>
              <p className="text-zinc-200">{proctorWarning}</p>
            </div>
          )}

          <Card className="p-4 space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
              Question Navigator
            </h3>
            <div className="grid grid-cols-5 gap-2">
              {questions.map((item, idx) => {
                const ans = answers[item.id];
                const isAnswered =
                  ans &&
                  (ans.selectedOptionIds.length > 0 ||
                    ans.numericalAnswer !== "" ||
                    ans.textAnswer.trim() !== "");
                const isReview = ans?.isMarkedForReview;
                const isCurrent = idx === currentIdx;

                return (
                  <button
                    key={item.id}
                    onClick={() => setCurrentIdx(idx)}
                    className={`h-9 rounded-lg border text-xs font-semibold transition cursor-pointer ${
                      isCurrent
                        ? "border-indigo-500 ring-2 ring-indigo-500/30"
                        : "border-[var(--border)]"
                    } ${
                      isReview
                        ? "bg-amber-500/20 text-amber-400"
                        : isAnswered
                        ? "bg-emerald-500/20 text-emerald-400"
                        : "bg-[var(--muted)]/50"
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap gap-3 pt-2 text-[10px] text-[var(--muted-foreground)]">
              <span className="flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-emerald-400" /> Answered
              </span>
              <span className="flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-amber-400" /> Review
              </span>
              <span className="flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-zinc-500" /> Unvisited
              </span>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
