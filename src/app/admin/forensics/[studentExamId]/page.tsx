"use client";

import React, { useEffect, useState, use } from "react";
import Link from "next/link";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import {
  ArrowLeft,
  Download,
  ShieldAlert,
  Laptop,
  Clock,
  User,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";
import { Badge, Button, Card, Input, Textarea } from "@/components/ui/primitives";
import { formatDateTime, formatDuration } from "@/lib/utils";

interface ForensicsResponse {
  forensics: {
    studentExam: {
      id: string;
      status: string;
      score: number | null;
      totalMarks: number | null;
      percentage: number | null;
      startedAt: string | null;
      submittedAt: string | null;
      timeSpentSeconds: number;
      student: {
        studentCode: string;
        department: string | null;
        user: { name: string; email: string; lastLoginAt: string | null };
        batch: { name: string; code: string } | null;
      };
      examination: {
        title: string;
        code: string;
        durationMinutes: number;
        questions: {
          id: string;
          type: string;
          prompt: string;
          marks: number;
          options: { id: string; label: string; isCorrect: boolean }[];
        }[];
      };
      answers: {
        id: string;
        questionId: string;
        selectedOptionIds: string | null;
        numericalAnswer: number | null;
        textAnswer: string | null;
        codeAnswer: string | null;
        marksAwarded: number | null;
      }[];
      sessions: {
        id: string;
        ipAddress: string | null;
        approximateRegion: string | null;
        userAgent: string | null;
        startedAt: string;
        endedAt: string | null;
        loginTimestamp: string;
        logoutTimestamp: string | null;
        deviceInfo: {
          browserName: string | null;
          browserVersion: string | null;
          browserEngine: string | null;
          osName: string | null;
          osVersion: string | null;
          deviceType: string | null;
          screenResolution: string | null;
          viewportDimensions: string | null;
          outerDimensions: string | null;
          pixelRatio: number | null;
          isMultiMonitor: boolean | null;
          timezone: string | null;
          language: string | null;
          networkType: string | null;
          networkDownlink: string | null;
          networkRttMs: number | null;
          cpuCores: number | null;
          deviceMemoryGb: number | null;
          gpuRenderer: string | null;
          cameraLabel: string | null;
          micLabel: string | null;
          isWebdriver: boolean | null;
          extendedJson: string | null;
        } | null;
        recordings: {
          id: string;
          type: string;
          mimeType: string;
          capturedAt: string;
        }[];
      }[];
      adminReview: {
        status: string;
        remarks: string | null;
        reviewedAt: string | null;
        reviewer?: { user: { name: string } } | null;
      } | null;
    };
    timeline: {
      id: string;
      eventType: string;
      category: string;
      severity: string;
      description: string;
      confidence: number | null;
      timestamp: string;
    }[];
    riskAssessment: {
      overallScore: number;
      riskLevel: string;
      summary: string;
      indicators: {
        eventDescription: string;
        timestamp: string;
        severity: string;
        evidence: string;
        confidenceLevel: number;
        recommendedAction: string;
        count: number;
      }[];
    } | null;
  };
}

export default function StudentForensicsPage({
  params,
}: {
  params: Promise<{ studentExamId: string }>;
}) {
  const { studentExamId } = use(params);
  const [data, setData] = useState<ForensicsResponse["forensics"] | null>(null);
  const [reviewStatus, setReviewStatus] = useState("REVIEWED");
  const [remarks, setRemarks] = useState("");
  const [savedNotice, setSavedNotice] = useState("");
  const [gradeInputs, setGradeInputs] = useState<Record<string, string>>({});
  const [gradeNotice, setGradeNotice] = useState("");

  async function loadForensics() {
    const res = await fetch(`/api/admin/forensics/${studentExamId}`);
    if (res.ok) {
      const d: ForensicsResponse = await res.json();
      setData(d.forensics);
      const initialGrades: Record<string, string> = {};
      for (const ans of d.forensics.studentExam.answers || []) {
        initialGrades[ans.id] = ans.marksAwarded !== null && ans.marksAwarded !== undefined ? String(ans.marksAwarded) : "0";
      }
      setGradeInputs(initialGrades);
      if (d.forensics.studentExam.adminReview) {
        setReviewStatus(d.forensics.studentExam.adminReview.status);
        setRemarks(d.forensics.studentExam.adminReview.remarks || "");
      }
    }
  }

  async function handleSaveGrades(e: React.FormEvent) {
    e.preventDefault();
    if (!data) return;
    const grades = (data.studentExam.answers || []).map((a) => ({
      answerId: a.id,
      marksAwarded: Number(gradeInputs[a.id] ?? a.marksAwarded ?? 0),
    }));
    const res = await fetch(`/api/admin/forensics/${studentExamId}/grade`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ grades }),
    });
    if (res.ok) {
      setGradeNotice("Grades saved & examination marked EVALUATED.");
      loadForensics();
    }
  }

  useEffect(() => {
    loadForensics();
  }, [studentExamId]);

  async function handleSaveReview(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch(`/api/admin/forensics/${studentExamId}/review`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: reviewStatus, remarks }),
    });
    if (res.ok) {
      setSavedNotice("Administrator review saved.");
      loadForensics();
    }
  }

  function exportTimelinePdf() {
    if (!data) return;
    const { studentExam, timeline, riskAssessment } = data;
    const doc = new jsPDF();
    doc.setFontSize(16);
    doc.text("ProctorOS — Student Examination Forensics Report", 14, 18);
    doc.setFontSize(10);
    doc.text(
      `Student: ${studentExam.student.user.name} (${studentExam.student.studentCode})`,
      14,
      28
    );
    doc.text(`Exam: ${studentExam.examination.title} (${studentExam.examination.code})`, 14, 34);
    doc.text(
      `AI Risk Indicator: ${riskAssessment?.overallScore ?? 0}/100 (${riskAssessment?.riskLevel ?? "LOW"})`,
      14,
      40
    );

    autoTable(doc, {
      startY: 48,
      head: [["Time", "Category", "Event", "Severity", "Description"]],
      body: timeline.map((ev) => [
        new Date(ev.timestamp).toLocaleTimeString(),
        ev.category,
        ev.eventType,
        ev.severity,
        ev.description,
      ]),
    });

    doc.save(`forensics-${studentExam.student.studentCode}-${studentExam.examination.code}.pdf`);
  }

  if (!data) {
    return <div className="p-8 text-sm text-[var(--muted-foreground)]">Loading forensic report...</div>;
  }

  const { studentExam, timeline, riskAssessment } = data;
  const primarySession = studentExam.sessions[0];
  const device = primarySession?.deviceInfo;
  const allRecordings = studentExam.sessions.flatMap((s) => s.recordings);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            href="/admin/monitoring"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border)] hover:bg-[var(--muted)]"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <h1 className="text-xl font-semibold tracking-tight">
              Forensics: {studentExam.student.user.name}
            </h1>
            <p className="text-xs text-[var(--muted-foreground)]">
              {studentExam.student.studentCode} · {studentExam.examination.title} (
              {studentExam.examination.code})
            </p>
          </div>
        </div>
        <Button variant="outline" onClick={exportTimelinePdf}>
          <Download className="h-4 w-4" /> Export Forensic PDF
        </Button>
      </div>

      {/* Top 3 Info Cards */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-5 space-y-2 text-xs">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <User className="h-4 w-4 text-indigo-400" /> Student Information
          </h2>
          <div className="flex justify-between">
            <span className="text-[var(--muted-foreground)]">Full Name</span>
            <span className="font-medium">{studentExam.student.user.name}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[var(--muted-foreground)]">Student ID</span>
            <span className="font-mono">{studentExam.student.studentCode}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[var(--muted-foreground)]">Email</span>
            <span>{studentExam.student.user.email}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[var(--muted-foreground)]">Batch</span>
            <span>{studentExam.student.batch?.name || "Unassigned"}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[var(--muted-foreground)]">Score</span>
            <span className="font-semibold text-emerald-400">
              {studentExam.score ?? 0} / {studentExam.totalMarks ?? 0} ({studentExam.percentage ?? 0}%)
            </span>
          </div>
        </Card>

        <Card className="p-5 space-y-2 text-xs">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <Laptop className="h-4 w-4 text-cyan-400" /> Full System &amp; Device Forensics
          </h2>
          <div className="flex justify-between">
            <span className="text-[var(--muted-foreground)]">IP / Region</span>
            <span>
              {primarySession?.ipAddress || "—"} ({primarySession?.approximateRegion || "—"})
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[var(--muted-foreground)]">Browser / Engine</span>
            <span>
              {device?.browserName || "—"} {device?.browserVersion || ""} ({device?.browserEngine || "—"})
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[var(--muted-foreground)]">OS / Device</span>
            <span>
              {device?.osName || "—"} {device?.osVersion || ""} · {device?.deviceType || "—"}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[var(--muted-foreground)]">Screen / Viewport / Outer</span>
            <span>
              {device?.screenResolution || "—"} / {device?.viewportDimensions || "—"} / {device?.outerDimensions || "—"}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[var(--muted-foreground)]">Multi-Monitor / DPR</span>
            <span>
              <strong className={device?.isMultiMonitor ? "text-amber-400" : ""}>
                {device?.isMultiMonitor ? "YES (Extended)" : "Single"}
              </strong>{" "}
              · {device?.pixelRatio ?? 1}x
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[var(--muted-foreground)]">CPU / RAM</span>
            <span>
              {device?.cpuCores ?? "—"} cores · {device?.deviceMemoryGb ? `${device.deviceMemoryGb} GB` : "—"}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[var(--muted-foreground)] shrink-0">GPU Renderer</span>
            <span className="truncate text-right" title={device?.gpuRenderer || ""}>
              {device?.gpuRenderer || "—"}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[var(--muted-foreground)] shrink-0">Camera / Mic</span>
            <span className="truncate text-right" title={`${device?.cameraLabel || ""} | ${device?.micLabel || ""}`}>
              {device?.cameraLabel || "—"} / {device?.micLabel || "—"}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[var(--muted-foreground)]">Automation (WebDriver)</span>
            <span className={device?.isWebdriver ? "font-bold text-red-400" : "text-emerald-400"}>
              {device?.isWebdriver ? "DETECTED" : "Clean (False)"}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[var(--muted-foreground)]">Network / RTT / TZ</span>
            <span>
              {device?.networkType || "—"} ({device?.networkDownlink || "—"}, {device?.networkRttMs ?? "—"}ms) · {device?.timezone || "—"}
            </span>
          </div>
        </Card>

        <Card className="p-5 space-y-2 text-xs">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <Clock className="h-4 w-4 text-emerald-400" /> Session Information
          </h2>
          <div className="flex justify-between">
            <span className="text-[var(--muted-foreground)]">Status</span>
            <Badge variant="info">{studentExam.status}</Badge>
          </div>
          <div className="flex justify-between">
            <span className="text-[var(--muted-foreground)]">Started At</span>
            <span>{formatDateTime(studentExam.startedAt)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[var(--muted-foreground)]">Submitted At</span>
            <span>{formatDateTime(studentExam.submittedAt)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[var(--muted-foreground)]">Duration</span>
            <span className="font-mono">{formatDuration(studentExam.timeSpentSeconds)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[var(--muted-foreground)]">Total Events</span>
            <span>{timeline.length}</span>
          </div>
        </Card>
      </div>

      {/* AI Risk Assessment */}
      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border)] pb-4">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="h-5 w-5 text-amber-400" />
            <div>
              <h2 className="text-sm font-semibold">AI-Assisted Cheating Risk Analysis</h2>
              <p className="text-[11px] text-[var(--muted-foreground)]">
                Preliminary automated signal only — never proof of misconduct without administrator verification.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-2xl font-bold">{riskAssessment?.overallScore ?? 0}/100</span>
            <Badge
              variant={
                riskAssessment?.riskLevel === "HIGH"
                  ? "danger"
                  : riskAssessment?.riskLevel === "MEDIUM"
                  ? "warning"
                  : "success"
              }
            >
              {riskAssessment?.riskLevel ?? "LOW"} RISK
            </Badge>
          </div>
        </div>

        <p className="mt-3 text-xs text-[var(--muted-foreground)]">
          {riskAssessment?.summary || "No risk assessment generated yet."}
        </p>

        {riskAssessment?.indicators && riskAssessment.indicators.length > 0 && (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {riskAssessment.indicators.map((ind, i) => (
              <div key={i} className="rounded-lg border border-[var(--border)] p-3 text-xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold flex items-center gap-1.5">
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
                    {ind.eventDescription}
                  </span>
                  <Badge variant={ind.severity === "HIGH" ? "danger" : "warning"}>
                    {ind.severity} · {Math.round(ind.confidenceLevel * 100)}% conf
                  </Badge>
                </div>
                <p className="text-[var(--muted-foreground)]">Evidence: {ind.evidence}</p>
                <p className="text-indigo-400">Recommended: {ind.recommendedAction}</p>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Chronological Event Timeline + Admin Review */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-2">
          <h2 className="mb-4 text-sm font-semibold">Chronological Event Timeline</h2>
          <div className="space-y-3 max-h-96 overflow-y-auto pr-2">
            {timeline.map((ev) => (
              <div key={ev.id} className="flex gap-3 text-xs border-l-2 border-[var(--border)] pl-3 py-1">
                <span className="font-mono text-[var(--muted-foreground)] shrink-0">
                  {new Date(ev.timestamp).toLocaleTimeString()}
                </span>
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">{ev.eventType}</span>
                    <Badge variant="outline">{ev.category}</Badge>
                    <Badge
                      variant={
                        ev.severity === "HIGH" || ev.severity === "CRITICAL"
                          ? "danger"
                          : ev.severity === "MEDIUM"
                          ? "warning"
                          : "info"
                      }
                    >
                      {ev.severity}
                    </Badge>
                  </div>
                  <p className="mt-0.5 text-[var(--muted-foreground)]">{ev.description}</p>
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-5 space-y-4">
          <h2 className="text-sm font-semibold">Administrator Review Decision</h2>
          {savedNotice && (
            <div className="flex items-center gap-2 rounded-lg bg-emerald-500/15 p-2.5 text-xs text-emerald-400">
              <CheckCircle2 className="h-4 w-4" /> {savedNotice}
            </div>
          )}
          <form onSubmit={handleSaveReview} className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Resolution Status</label>
              <select
                value={reviewStatus}
                onChange={(e) => setReviewStatus(e.target.value)}
                className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 text-xs"
              >
                <option value="PENDING">PENDING</option>
                <option value="REVIEWED">REVIEWED (Cleared)</option>
                <option value="DISMISSED">DISMISSED (False Positive)</option>
                <option value="ESCALATED">ESCALATED (Academic Committee)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Administrative Remarks</label>
              <Textarea
                rows={4}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Document your review findings and decision..."
              />
            </div>
            <Button type="submit" className="w-full">
              Save Review Decision
            </Button>
          </form>

          {allRecordings.length > 0 && (
            <div className="border-t border-[var(--border)] pt-4">
              <h3 className="mb-2 text-xs font-semibold">Captured Snapshots / Recordings</h3>
              <div className="grid grid-cols-2 gap-2">
                {allRecordings.slice(0, 4).map((rec) => (
                  <a
                    key={rec.id}
                    href={`/api/recordings/${rec.id}`}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded border border-[var(--border)] p-2 text-[11px] hover:border-indigo-500"
                  >
                    {rec.type} · {new Date(rec.capturedAt).toLocaleTimeString()}
                  </a>
                ))}
              </div>
            </div>
          )}
        </Card>
      </div>

      {/* Student Answers & Manual Grading */}
      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-3">
          <div>
            <h2 className="text-sm font-semibold">Student Responses &amp; Manual Grading</h2>
            <p className="text-[11px] text-[var(--muted-foreground)]">
              Evaluate Descriptive and Code responses or adjust marks. Saving updates total score and sets status to EVALUATED.
            </p>
          </div>
          {gradeNotice && <Badge variant="success">{gradeNotice}</Badge>}
        </div>

        <form onSubmit={handleSaveGrades} className="space-y-4">
          {studentExam.examination.questions?.map((q, idx) => {
            const ans = studentExam.answers?.find((a) => a.questionId === q.id);
            const selectedIds: string[] = ans?.selectedOptionIds ? JSON.parse(ans.selectedOptionIds) : [];
            const selectedLabels = q.options
              .filter((o) => selectedIds.includes(o.id))
              .map((o) => o.label)
              .join(", ");

            return (
              <div key={q.id} className="rounded-lg border border-[var(--border)] p-4 text-xs space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">Q{idx + 1}.</span>
                    <Badge variant="outline">{q.type}</Badge>
                    <span className="text-[var(--muted-foreground)]">Max {q.marks} marks</span>
                  </div>
                  {ans && (
                    <div className="flex items-center gap-2">
                      <span className="text-[var(--muted-foreground)]">Awarded:</span>
                      <Input
                        type="number"
                        step="0.5"
                        min={-q.marks}
                        max={q.marks}
                        value={gradeInputs[ans.id] ?? "0"}
                        onChange={(e) => setGradeInputs({ ...gradeInputs, [ans.id]: e.target.value })}
                        className="h-7 w-20 text-xs font-mono"
                      />
                    </div>
                  )}
                </div>
                <p className="text-sm">{q.prompt}</p>
                {!ans ? (
                  <p className="italic text-[var(--muted-foreground)]">No response submitted.</p>
                ) : q.type === "CODE" ? (
                  <pre className="overflow-x-auto rounded bg-zinc-950 p-3 font-mono text-[11px] text-zinc-100">
                    {ans.codeAnswer || "(empty)"}
                  </pre>
                ) : q.type === "DESCRIPTIVE" ? (
                  <div className="rounded bg-[var(--muted)]/40 p-3 whitespace-pre-wrap">
                    {ans.textAnswer || "(empty)"}
                  </div>
                ) : q.type === "NUMERICAL" ? (
                  <div className="font-mono">Answer: {ans.numericalAnswer ?? "—"}</div>
                ) : (
                  <div>Selected: {selectedLabels || "—"}</div>
                )}
              </div>
            );
          })}
          {studentExam.answers?.length > 0 && (
            <div className="flex justify-end">
              <Button type="submit">Save Grades &amp; Finalize Evaluation</Button>
            </div>
          )}
        </form>
      </Card>
    </div>
  );
}
