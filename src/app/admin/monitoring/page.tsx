"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { io, Socket } from "socket.io-client";
import {
  Camera,
  CameraOff,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  Wifi,
  WifiOff,
  AlertTriangle,
  ExternalLink,
  RefreshCw,
  MessageSquareWarning,
  Video,
  X,
} from "lucide-react";
import { Badge, Button, Card } from "@/components/ui/primitives";
import { formatDuration } from "@/lib/utils";

interface LiveCard {
  sessionId: string;
  studentExaminationId: string;
  studentName: string;
  studentCode: string;
  studentEmail?: string;
  batchName?: string;
  examTitle: string;
  examCode?: string;
  durationSeconds: number;
  answeredCount: number;
  totalQuestions: number;
  webcamActive: boolean;
  micActive: boolean;
  screenShareActive: boolean;
  connectionStatus: string;
  riskScore: number;
  latestEvent: string;
  snapshotDataUrl?: string | null;
  screenSnapshotDataUrl?: string | null;
  tabViolationCount?: number;
  statusColor: "GREEN" | "YELLOW" | "RED";
}

interface LiveAlert {
  sessionId: string;
  studentName: string;
  studentCode: string;
  examTitle: string;
  eventType: string;
  severity: string;
  description: string;
  timestamp: string;
}

export default function LiveMonitoringPage() {
  const [sessions, setSessions] = useState<LiveCard[]>([]);
  const [alerts, setAlerts] = useState<LiveAlert[]>([]);
  const [connected, setConnected] = useState(false);
  const [liveWatchSession, setLiveWatchSession] = useState<LiveCard | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const peerRef = useRef<RTCPeerConnection | null>(null);
  const liveVideoRef = useRef<HTMLVideoElement | null>(null);

  async function fetchLive() {
    const res = await fetch("/api/admin/monitoring/live");
    if (res.ok) {
      const d = await res.json();
      setSessions(d.sessions || []);
    }
  }

  useEffect(() => {
    fetchLive();

    const socket: Socket = io({ path: "/socket.io" });
    socketRef.current = socket;

    socket.on("connect", () => {
      setConnected(true);
      socket.emit("admin:join");
    });

    socket.on("disconnect", () => setConnected(false));

    socket.on("monitoring:session-joined", () => {
      fetchLive();
    });

    socket.on("monitoring:telemetry", (telemetry: Partial<LiveCard> & { sessionId: string }) => {
      setSessions((prev) => {
        const idx = prev.findIndex((s) => s.sessionId === telemetry.sessionId);
        if (idx === -1) {
          fetchLive();
          return prev;
        }
        const updated = [...prev];
        const current = updated[idx];
        const risk = telemetry.riskScore ?? current.riskScore;
        const conn = telemetry.connectionStatus ?? current.connectionStatus;
        const wc = telemetry.webcamActive ?? current.webcamActive;
        const ss = telemetry.screenShareActive ?? current.screenShareActive;
        const statusColor: "GREEN" | "YELLOW" | "RED" =
          conn === "DISCONNECTED" || risk >= 61
            ? "RED"
            : risk >= 31 || !wc || !ss
            ? "YELLOW"
            : "GREEN";

        updated[idx] = {
          ...current,
          ...telemetry,
          statusColor,
        };
        return updated;
      });
    });

    socket.on("monitoring:alert", (alert: LiveAlert) => {
      setAlerts((prev) => [alert, ...prev].slice(0, 30));
    });

    socket.on("monitoring:session-ended", ({ sessionId }: { sessionId: string }) => {
      setSessions((prev) => prev.filter((s) => s.sessionId !== sessionId));
    });

    socket.on("webrtc:offer", async (data: { sessionId: string; offer: RTCSessionDescriptionInit }) => {
      try {
        peerRef.current?.close();
        const pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
        peerRef.current = pc;
        pc.ontrack = (ev) => {
          if (liveVideoRef.current && ev.streams[0]) {
            liveVideoRef.current.srcObject = ev.streams[0];
          }
        };
        pc.onicecandidate = (ev) => {
          if (ev.candidate) {
            socket.emit("webrtc:ice", { sessionId: data.sessionId, candidate: ev.candidate, target: "student" });
          }
        };
        await pc.setRemoteDescription(new RTCSessionDescription(data.offer));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socket.emit("webrtc:answer", { sessionId: data.sessionId, answer });
      } catch {
        // ignore WebRTC negotiation error
      }
    });

    socket.on("webrtc:ice", async (data: { sessionId: string; candidate: RTCIceCandidateInit; target: string }) => {
      if (data.target === "admin" && peerRef.current && data.candidate) {
        await peerRef.current.addIceCandidate(new RTCIceCandidate(data.candidate)).catch(() => {});
      }
    });

    const interval = setInterval(fetchLive, 5000);

    return () => {
      clearInterval(interval);
      peerRef.current?.close();
      socket.disconnect();
    };
  }, []);

  async function handleSendWarning(e: React.MouseEvent, s: LiveCard) {
    e.preventDefault();
    e.stopPropagation();
    const msg = window.prompt(`Send live warning to ${s.studentName}:`, "Please keep your eyes on the screen and remain in full-screen mode.");
    if (!msg) return;
    await fetch("/api/admin/monitoring/warn", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId: s.sessionId, message: msg }),
    });
  }

  function handleWatchLive(e: React.MouseEvent, s: LiveCard) {
    e.preventDefault();
    e.stopPropagation();
    setLiveWatchSession(s);
    socketRef.current?.emit("webrtc:request", { sessionId: s.sessionId });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-semibold tracking-tight">Live Examination Monitoring</h1>
            <Badge variant={connected ? "success" : "warning"}>
              <span className="h-1.5 w-1.5 rounded-full bg-current animate-pulse" />
              {connected ? "Socket Connected" : "Reconnecting..."}
            </Badge>
          </div>
          <p className="text-xs text-[var(--muted-foreground)]">
            Real-time student telemetry grid. Click any student card to inspect full forensic timeline.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={fetchLive}>
          <RefreshCw className="h-3.5 w-3.5" /> Refresh Grid
        </Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-4">
        {/* Student Grid */}
        <div className="lg:col-span-3">
          {sessions.length === 0 ? (
            <Card className="p-12 text-center">
              <p className="text-sm font-medium">No students are currently taking an examination.</p>
              <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                When a student starts a proctored exam, their live monitoring card will appear here automatically.
              </p>
            </Card>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {sessions.map((s) => {
                const borderClass =
                  s.statusColor === "RED"
                    ? "border-red-500/60"
                    : s.statusColor === "YELLOW"
                    ? "border-amber-500/60"
                    : "border-emerald-500/40";

                const badgeVariant =
                  s.statusColor === "RED"
                    ? "danger"
                    : s.statusColor === "YELLOW"
                    ? "warning"
                    : "success";

                return (
                  <Link key={s.sessionId} href={`/admin/forensics/${s.studentExaminationId}`}>
                    <Card className={`overflow-hidden transition hover:shadow-md ${borderClass}`}>
                      {/* Webcam Preview */}
                      <div className="relative h-36 w-full bg-zinc-950 flex items-center justify-center">
                        {s.snapshotDataUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={s.snapshotDataUrl}
                            alt={s.studentName}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="text-xs text-zinc-500">
                            {s.webcamActive ? "Awaiting webcam frame..." : "Webcam disabled"}
                          </div>
                        )}
                        <div className="absolute left-2.5 top-2.5">
                          <Badge variant={badgeVariant}>
                            {s.statusColor === "GREEN"
                              ? "Normal"
                              : s.statusColor === "YELLOW"
                              ? "Review"
                              : "Critical"}
                          </Badge>
                        </div>
                        <div className="absolute right-2.5 top-2.5 rounded bg-black/70 px-2 py-0.5 font-mono text-[11px] text-white">
                          {formatDuration(s.durationSeconds)}
                        </div>
                      </div>

                      {/* Card Body */}
                      <div className="p-4 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-sm font-semibold flex items-center gap-1.5">
                              {s.studentName}
                              <ExternalLink className="h-3 w-3 text-[var(--muted-foreground)]" />
                            </div>
                            <div className="text-[11px] text-[var(--muted-foreground)]">
                              {s.studentCode} · {s.examTitle}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="text-[10px] uppercase text-[var(--muted-foreground)]">Risk</div>
                            <div
                              className={`text-sm font-bold ${
                                s.riskScore >= 61
                                  ? "text-red-400"
                                  : s.riskScore >= 31
                                  ? "text-amber-400"
                                  : "text-emerald-400"
                              }`}
                            >
                              {s.riskScore}
                            </div>
                          </div>
                        </div>

                        {/* Hardware & Network Status Row */}
                        <div className="flex items-center justify-between rounded-lg bg-[var(--muted)]/50 px-3 py-1.5 text-xs">
                          <span title="Webcam">
                            {s.webcamActive ? (
                              <Camera className="h-3.5 w-3.5 text-emerald-400" />
                            ) : (
                              <CameraOff className="h-3.5 w-3.5 text-red-400" />
                            )}
                          </span>
                          <span title="Microphone">
                            {s.micActive ? (
                              <Mic className="h-3.5 w-3.5 text-emerald-400" />
                            ) : (
                              <MicOff className="h-3.5 w-3.5 text-red-400" />
                            )}
                          </span>
                          <span title="Screen Share">
                            {s.screenShareActive ? (
                              <Monitor className="h-3.5 w-3.5 text-emerald-400" />
                            ) : (
                              <MonitorOff className="h-3.5 w-3.5 text-amber-400" />
                            )}
                          </span>
                          <span title="Connection">
                            {s.connectionStatus === "ONLINE" ? (
                              <Wifi className="h-3.5 w-3.5 text-emerald-400" />
                            ) : (
                              <WifiOff className="h-3.5 w-3.5 text-red-400" />
                            )}
                          </span>
                          <span className="font-mono text-[11px] text-[var(--muted-foreground)]">
                            {s.answeredCount}/{s.totalQuestions} ans
                          </span>
                        </div>

                        <div className="truncate text-[11px] text-[var(--muted-foreground)]">
                          Latest: <span className="text-[var(--foreground)]">{s.latestEvent}</span>
                        </div>
                        {s.screenSnapshotDataUrl && (
                          <div className="space-y-1 pt-1">
                            <div className="flex items-center justify-between text-[10px] text-amber-400">
                              <span>Last Screen Capture (Tab/Focus Switch)</span>
                              {s.tabViolationCount ? <span>{s.tabViolationCount} switches</span> : null}
                            </div>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={s.screenSnapshotDataUrl}
                              alt="Shared screen snapshot"
                              className="h-20 w-full rounded border border-amber-500/30 object-cover"
                            />
                          </div>
                        )}
                        <div className="flex gap-2 pt-2 border-t border-[var(--border)]">
                          <Button
                            size="sm"
                            variant="outline"
                            className="flex-1 text-[11px] h-7"
                            onClick={(e) => handleSendWarning(e, s)}
                          >
                            <MessageSquareWarning className="h-3 w-3" /> Warn
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            className="flex-1 text-[11px] h-7"
                            onClick={(e) => handleWatchLive(e, s)}
                          >
                            <Video className="h-3 w-3" /> Watch Live
                          </Button>
                        </div>
                      </div>
                    </Card>
                  </Link>
                );
              })}
            </div>
          )}
        </div>

        {/* Real-time Alert Feed */}
        <Card className="p-4 h-fit max-h-[75vh] overflow-y-auto">
          <h2 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
            <AlertTriangle className="h-3.5 w-3.5 text-amber-400" /> Live Alert Stream
          </h2>
          {alerts.length === 0 ? (
            <p className="text-xs text-[var(--muted-foreground)]">
              Real-time proctoring events will stream here as they occur.
            </p>
          ) : (
            <div className="space-y-2.5">
              {alerts.map((a, i) => (
                <div key={i} className="rounded-lg border border-[var(--border)] p-2.5 text-xs">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-semibold">{a.studentName}</span>
                    <Badge
                      variant={
                        a.severity === "CRITICAL" || a.severity === "HIGH" ? "danger" : "warning"
                      }
                    >
                      {a.eventType}
                    </Badge>
                  </div>
                  <p className="mt-1 text-[11px] text-[var(--muted-foreground)]">{a.description}</p>
                  <p className="mt-1 text-[10px] text-[var(--muted-foreground)]">
                    {new Date(a.timestamp).toLocaleTimeString()}
                  </p>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Live WebRTC Stream Modal */}
      {liveWatchSession && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-6 backdrop-blur-sm">
          <Card className="w-full max-w-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3">
              <div>
                <h3 className="text-sm font-semibold">Live WebRTC Stream — {liveWatchSession.studentName}</h3>
                <p className="text-[11px] text-[var(--muted-foreground)]">{liveWatchSession.examTitle}</p>
              </div>
              <button
                onClick={() => {
                  peerRef.current?.close();
                  setLiveWatchSession(null);
                }}
                className="cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="bg-zinc-950 aspect-video flex items-center justify-center">
              <video ref={liveVideoRef} autoPlay playsInline className="h-full w-full object-contain" />
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
