"use client";

import React, { useEffect, useState, use } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, XCircle, Award } from "lucide-react";
import { Badge, Card } from "@/components/ui/primitives";

interface ResultData {
  id: string;
  status: string;
  score: number | null;
  totalMarks: number | null;
  percentage: number | null;
  examination: {
    title: string;
    code: string;
    questions: {
      id: string;
      type: string;
      prompt: string;
      imageUrl?: string | null;
      marks: number;
      explanation?: string | null;
      correctNumerical?: number | null;
      options: { id: string; label: string; isCorrect: boolean }[];
    }[];
  };
  answers: {
    questionId: string;
    selectedOptionIds: string | null;
    numericalAnswer: number | null;
    textAnswer: string | null;
    codeAnswer: string | null;
    isCorrect: boolean | null;
    marksAwarded: number | null;
  }[];
}

export default function StudentResultDetailPage({
  params,
}: {
  params: Promise<{ studentExamId: string }>;
}) {
  const { studentExamId } = use(params);
  const [result, setResult] = useState<ResultData | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch(`/api/student/results/${studentExamId}`)
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) {
          setError(d.error || "Unable to load result breakdown.");
          return;
        }
        setResult(d.studentExam);
      })
      .catch(() => setError("Failed to load result breakdown."));
  }, [studentExamId]);

  if (error) {
    return (
      <div className="mx-auto max-w-3xl p-8 space-y-4">
        <Link href="/student" className="inline-flex items-center gap-1.5 text-xs text-indigo-400 hover:underline">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Dashboard
        </Link>
        <Card className="p-6 text-sm text-amber-400">{error}</Card>
      </div>
    );
  }

  if (!result) {
    return <div className="p-8 text-center text-sm text-[var(--muted-foreground)]">Loading result breakdown...</div>;
  }

  return (
    <div className="min-h-screen bg-[var(--background)] px-6 py-8">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="flex items-center justify-between">
          <Link href="/student" className="inline-flex items-center gap-1.5 text-xs text-indigo-400 hover:underline">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Dashboard
          </Link>
          <Badge variant="info">{result.status}</Badge>
        </div>

        <Card className="p-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-xs text-[var(--muted-foreground)]">{result.examination.code}</div>
            <h1 className="text-xl font-bold">{result.examination.title}</h1>
          </div>
          <div className="text-right">
            <div className="text-xs text-[var(--muted-foreground)]">Final Score</div>
            <div className="flex items-center gap-1.5 text-2xl font-bold text-emerald-400">
              <Award className="h-5 w-5" />
              {result.score ?? 0} / {result.totalMarks ?? 0} ({result.percentage ?? 0}%)
            </div>
          </div>
        </Card>

        <div className="space-y-4">
          {result.examination.questions.map((q, idx) => {
            const ans = result.answers.find((a) => a.questionId === q.id);
            const selectedIds: string[] = ans?.selectedOptionIds ? JSON.parse(ans.selectedOptionIds) : [];

            return (
              <Card key={q.id} className="p-5 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm">Question {idx + 1}</span>
                    <Badge variant="outline">{q.type}</Badge>
                  </div>
                  <div className="flex items-center gap-2 font-mono">
                    {ans?.isCorrect === true && <CheckCircle2 className="h-4 w-4 text-emerald-400" />}
                    {ans?.isCorrect === false && <XCircle className="h-4 w-4 text-red-400" />}
                    <span>
                      {ans?.marksAwarded ?? 0} / {q.marks} marks
                    </span>
                  </div>
                </div>

                <p className="text-sm">{q.prompt}</p>
                {q.imageUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={q.imageUrl}
                    alt="Question diagram"
                    className="max-h-56 rounded border border-[var(--border)] bg-white p-1 object-contain"
                  />
                )}

                {q.options.length > 0 && (
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    {q.options.map((o) => {
                      const picked = selectedIds.includes(o.id);
                      return (
                        <div
                          key={o.id}
                          className={`rounded border px-3 py-2 ${
                            o.isCorrect
                              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-400"
                              : picked
                              ? "border-red-500/40 bg-red-500/10 text-red-400"
                              : "border-[var(--border)]"
                          }`}
                        >
                          {o.label} {o.isCorrect ? "✓" : picked ? "✗ (Your choice)" : ""}
                        </div>
                      );
                    })}
                  </div>
                )}

                {q.type === "NUMERICAL" && (
                  <div className="font-mono">
                    Your Answer: {ans?.numericalAnswer ?? "—"} · Correct: {q.correctNumerical ?? "—"}
                  </div>
                )}

                {q.type === "DESCRIPTIVE" && (
                  <div className="rounded bg-[var(--muted)]/40 p-3 whitespace-pre-wrap">
                    {ans?.textAnswer || "(No response)"}
                  </div>
                )}

                {q.type === "CODE" && (
                  <pre className="overflow-x-auto rounded bg-zinc-950 p-3 font-mono text-[11px] text-zinc-100">
                    {ans?.codeAnswer || "(No code)"}
                  </pre>
                )}

                {q.explanation && (
                  <div className="rounded border border-indigo-500/30 bg-indigo-500/10 p-2.5 text-indigo-300">
                    Explanation: {q.explanation}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      </div>
    </div>
  );
}
