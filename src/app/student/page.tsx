"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ShieldCheck,
  Clock,
  Play,
  CheckCircle2,
  Calendar,
  LogOut,
  User,
  Award,
} from "lucide-react";
import { Badge, Button, Card } from "@/components/ui/primitives";
import { ThemeToggle } from "@/components/theme-toggle";
import { formatDateTime } from "@/lib/utils";

interface StudentExamItem {
  id: string;
  status: string;
  score: number | null;
  totalMarks: number | null;
  percentage: number | null;
  submittedAt: string | null;
  examination: {
    id: string;
    title: string;
    code: string;
    description: string | null;
    instructions: string;
    durationMinutes: number;
    startTime: string;
    endTime: string;
    totalMarks: number;
    status: string;
    _count: { questions: number };
  };
}

interface StudentProfile {
  id: string;
  studentCode: string;
  department: string | null;
  user: { name: string; email: string };
  batch: { name: string; code: string } | null;
  studentExams: StudentExamItem[];
}

export default function StudentDashboardPage() {
  const router = useRouter();
  const [student, setStudent] = useState<StudentProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/student/dashboard")
      .then(async (r) => {
        if (!r.ok) {
          router.push("/login");
          return;
        }
        const d = await r.json();
        setStudent(d.student);
        setLoading(false);
      })
      .catch(() => router.push("/login"));
  }, [router]);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
  }

  if (loading || !student) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-[var(--muted-foreground)]">
        Loading Student Portal...
      </div>
    );
  }

  const activeOrRegistered = student.studentExams.filter(
    (se) =>
      ["REGISTERED", "IN_PROGRESS"].includes(se.status) &&
      se.examination.status === "ACTIVE"
  );
  const upcoming = student.studentExams.filter(
    (se) =>
      se.status === "REGISTERED" && se.examination.status === "SCHEDULED"
  );
  const previous = student.studentExams.filter((se) =>
    ["SUBMITTED", "AUTO_SUBMITTED", "EVALUATED"].includes(se.status)
  );

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)]">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--background)]/80 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600 text-white">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <span className="text-sm font-semibold tracking-tight">ProctorOS Student</span>
          </div>
          <div className="flex items-center gap-3">
            <ThemeToggle />
            <Button variant="ghost" size="sm" onClick={handleLogout}>
              <LogOut className="h-4 w-4" /> Sign out
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-8 px-6 py-8">
        {/* Student Profile Banner */}
        <Card className="flex flex-wrap items-center justify-between gap-4 p-6">
          <div className="flex items-center gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-indigo-600/20 text-indigo-400">
              <User className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-lg font-semibold">{student.user.name}</h1>
              <p className="text-xs text-[var(--muted-foreground)]">
                ID: <span className="font-mono text-[var(--foreground)]">{student.studentCode}</span> ·{" "}
                {student.user.email} · Batch: {student.batch?.code || "General"}
              </p>
            </div>
          </div>
          <div className="flex gap-6 text-center">
            <div>
              <div className="text-xl font-bold">{activeOrRegistered.length}</div>
              <div className="text-[11px] text-[var(--muted-foreground)]">Active</div>
            </div>
            <div>
              <div className="text-xl font-bold">{upcoming.length}</div>
              <div className="text-[11px] text-[var(--muted-foreground)]">Upcoming</div>
            </div>
            <div>
              <div className="text-xl font-bold">{previous.length}</div>
              <div className="text-[11px] text-[var(--muted-foreground)]">Completed</div>
            </div>
          </div>
        </Card>

        {/* Active Examinations */}
        <section className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
            Available &amp; In-Progress Examinations
          </h2>
          {activeOrRegistered.length === 0 ? (
            <Card className="p-6 text-xs text-[var(--muted-foreground)]">
              No active examinations right now.
            </Card>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {activeOrRegistered.map((se) => (
                <Card key={se.id} className="p-5 flex flex-col justify-between gap-4 border-indigo-500/30">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Badge variant="success">ACTIVE</Badge>
                      <span className="font-mono text-xs text-[var(--muted-foreground)]">
                        {se.examination.code}
                      </span>
                    </div>
                    <h3 className="text-base font-semibold">{se.examination.title}</h3>
                    <p className="text-xs text-[var(--muted-foreground)]">
                      {se.examination.description}
                    </p>
                    <div className="rounded-lg bg-[var(--muted)]/50 p-3 text-[11px] text-[var(--muted-foreground)] whitespace-pre-line">
                      {se.examination.instructions}
                    </div>
                  </div>
                  <div className="flex items-center justify-between border-t border-[var(--border)] pt-3">
                    <div className="flex items-center gap-3 text-xs text-[var(--muted-foreground)]">
                      <span className="flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" /> {se.examination.durationMinutes} min
                      </span>
                      <span>{se.examination._count.questions} questions</span>
                    </div>
                    <Link href={`/student/exam/${se.examination.id}`}>
                      <Button size="sm">
                        <Play className="h-3.5 w-3.5" />
                        {se.status === "IN_PROGRESS" ? "Resume Exam" : "Start Examination"}
                      </Button>
                    </Link>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </section>

        {/* Upcoming */}
        <section className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
            Upcoming Examinations
          </h2>
          {upcoming.length === 0 ? (
            <Card className="p-6 text-xs text-[var(--muted-foreground)]">No upcoming examinations.</Card>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {upcoming.map((se) => (
                <Card key={se.id} className="p-5 space-y-2">
                  <div className="flex items-center justify-between">
                    <Badge variant="info">SCHEDULED</Badge>
                    <span className="font-mono text-xs text-[var(--muted-foreground)]">
                      {se.examination.code}
                    </span>
                  </div>
                  <h3 className="text-sm font-semibold">{se.examination.title}</h3>
                  <div className="flex items-center gap-4 text-xs text-[var(--muted-foreground)]">
                    <span className="flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5" /> {formatDateTime(se.examination.startTime)}
                    </span>
                    <span className="flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" /> {se.examination.durationMinutes} min
                    </span>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </section>

        {/* Previous Results */}
        <section className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
            Previous Examination History &amp; Results
          </h2>
          {previous.length === 0 ? (
            <Card className="p-6 text-xs text-[var(--muted-foreground)]">
              You have not completed any examinations yet.
            </Card>
          ) : (
            <Card className="overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--border)] bg-[var(--muted)]/50 text-[var(--muted-foreground)]">
                  <tr>
                    <th className="px-4 py-3 font-medium">Examination</th>
                    <th className="px-4 py-3 font-medium">Submitted</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium text-right">Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {previous.map((se) => (
                    <tr key={se.id}>
                      <td className="px-4 py-3">
                        <div className="font-medium">{se.examination.title}</div>
                        <div className="text-[11px] text-[var(--muted-foreground)]">
                          {se.examination.code}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-[var(--muted-foreground)]">
                        {formatDateTime(se.submittedAt)}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant="success">
                          <CheckCircle2 className="h-3 w-3" /> {se.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold">
                        <div className="inline-flex items-center gap-3">
                          <span className="inline-flex items-center gap-1 text-emerald-400">
                            <Award className="h-3.5 w-3.5" />
                            {se.score ?? 0}/{se.totalMarks ?? se.examination.totalMarks} ({se.percentage ?? 0}%)
                          </span>
                          <Link
                            href={`/student/results/${se.id}`}
                            className="text-xs font-sans font-medium text-indigo-400 hover:underline"
                          >
                            View Details
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </section>
      </main>
    </div>
  );
}
