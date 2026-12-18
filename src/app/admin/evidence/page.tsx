"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ShieldAlert, ExternalLink, Clock, Camera, Trash2 } from "lucide-react";
import { Badge, Button, Card } from "@/components/ui/primitives";
import { formatDateTime } from "@/lib/utils";

interface EvidenceSession {
  id: string;
  status: string;
  student: { studentCode: string; user: { name: string; email: string } };
  examination: { title: string; code: string; retentionDays: number };
  riskAssessment: { overallScore: number; riskLevel: string } | null;
  adminReview: { status: string; remarks: string | null } | null;
  sessions: { _count: { proctoringEvents: number; recordings: number } }[];
}

interface RecordingItem {
  id: string;
  type: string;
  mimeType: string;
  capturedAt: string;
  expiresAt: string | null;
  examSession: {
    studentExamination: {
      id: string;
      student: { user: { name: string } };
      examination: { title: string; code: string };
    };
  };
}

export default function EvidenceCenterPage() {
  const [sessions, setSessions] = useState<EvidenceSession[]>([]);
  const [recordings, setRecordings] = useState<RecordingItem[]>([]);
  const [cleanupNotice, setCleanupNotice] = useState("");

  function loadEvidence() {
    fetch("/api/admin/evidence")
      .then((r) => r.json())
      .then((d) => {
        setSessions(d.sessions || []);
        setRecordings(d.recordings || []);
      });
  }

  useEffect(() => {
    loadEvidence();
  }, []);

  async function handleCleanupExpired() {
    const res = await fetch("/api/admin/recordings/cleanup", { method: "POST" });
    if (res.ok) {
      const d = await res.json();
      setCleanupNotice(`Cleaned ${d.deletedCount} expired recording(s) (${d.deletedFiles} file(s)).`);
      loadEvidence();
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Examination Evidence Center</h1>
          <p className="text-xs text-[var(--muted-foreground)]">
            Authorized review of examination recordings, timestamped snapshots, AI risk flags, and retention policies.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={handleCleanupExpired}>
          <Trash2 className="h-3.5 w-3.5" /> Clean Expired Media
        </Button>
      </div>

      {cleanupNotice && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-xs text-emerald-400">
          {cleanupNotice}
        </div>
      )}

      {/* Recordings / Snapshots */}
      <Card className="p-5">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
          <Camera className="h-4 w-4 text-indigo-400" /> Captured Media &amp; Snapshots ({recordings.length})
        </h2>
        {recordings.length === 0 ? (
          <p className="text-xs text-[var(--muted-foreground)]">
            No media recordings or snapshots captured yet.
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {recordings.map((rec) => (
              <div key={rec.id} className="rounded-lg border border-[var(--border)] p-3 text-xs space-y-1.5">
                <div className="flex items-center justify-between">
                  <Badge variant="info">{rec.type}</Badge>
                  <span className="text-[10px] text-[var(--muted-foreground)]">
                    {formatDateTime(rec.capturedAt)}
                  </span>
                </div>
                <div className="font-medium">{rec.examSession.studentExamination.student.user.name}</div>
                <div className="text-[11px] text-[var(--muted-foreground)]">
                  {rec.examSession.studentExamination.examination.code}
                </div>
                <div className="flex items-center justify-between pt-1">
                  <a
                    href={`/api/recordings/${rec.id}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-indigo-400 hover:underline"
                  >
                    View Media
                  </a>
                  <span className="flex items-center gap-1 text-[10px] text-[var(--muted-foreground)]">
                    <Clock className="h-3 w-3" /> Expires {formatDateTime(rec.expiresAt)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Flagged / Completed Sessions */}
      <Card className="overflow-hidden">
        <div className="border-b border-[var(--border)] px-5 py-3.5">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <ShieldAlert className="h-4 w-4 text-amber-400" /> Session Evidence &amp; Review Queue
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--border)] bg-[var(--muted)]/50 text-[var(--muted-foreground)]">
              <tr>
                <th className="px-4 py-3 font-medium">Student</th>
                <th className="px-4 py-3 font-medium">Examination</th>
                <th className="px-4 py-3 font-medium">Events</th>
                <th className="px-4 py-3 font-medium">AI Risk Score</th>
                <th className="px-4 py-3 font-medium">Review Status</th>
                <th className="px-4 py-3 font-medium">Retention</th>
                <th className="px-4 py-3 font-medium text-right">Forensics</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {sessions.map((s) => {
                const evCount = s.sessions.reduce((acc, sess) => acc + sess._count.proctoringEvents, 0);
                const riskLevel = s.riskAssessment?.riskLevel ?? "LOW";
                return (
                  <tr key={s.id} className="hover:bg-[var(--muted)]/20">
                    <td className="px-4 py-3">
                      <div className="font-medium">{s.student.user.name}</div>
                      <div className="text-[11px] text-[var(--muted-foreground)]">{s.student.studentCode}</div>
                    </td>
                    <td className="px-4 py-3">
                      {s.examination.title} ({s.examination.code})
                    </td>
                    <td className="px-4 py-3">{evCount}</td>
                    <td className="px-4 py-3">
                      <Badge
                        variant={
                          riskLevel === "HIGH" ? "danger" : riskLevel === "MEDIUM" ? "warning" : "success"
                        }
                      >
                        {s.riskAssessment?.overallScore ?? 0} ({riskLevel})
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant="outline">{s.adminReview?.status ?? "PENDING"}</Badge>
                    </td>
                    <td className="px-4 py-3 text-[var(--muted-foreground)]">
                      {s.examination.retentionDays} days
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/admin/forensics/${s.id}`}
                        className="inline-flex items-center gap-1 text-indigo-400 hover:underline"
                      >
                        Inspect <ExternalLink className="h-3 w-3" />
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
