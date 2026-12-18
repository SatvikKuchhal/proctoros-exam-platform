"use client";

import React, { useEffect, useState } from "react";
import {
  Plus,
  Copy,
  Trash2,
  Upload,
  UserPlus,
  FileText,
  Settings,
  CheckCircle2,
  X,
} from "lucide-react";
import Papa from "papaparse";
import * as XLSX from "xlsx";
import { Badge, Button, Card, Input, Textarea } from "@/components/ui/primitives";
import { formatDateTime } from "@/lib/utils";

interface OptionItem {
  id?: string;
  label: string;
  imageUrl?: string | null;
  isCorrect: boolean;
}

interface QuestionItem {
  id: string;
  type: string;
  prompt: string;
  imageUrl?: string | null;
  marks: number;
  negativeMarks: number;
  codeLanguage?: string;
  correctNumerical?: number;
  options: OptionItem[];
}

interface ExamItem {
  id: string;
  title: string;
  code: string;
  description?: string;
  instructions: string;
  durationMinutes: number;
  startTime: string;
  endTime: string;
  totalMarks: number;
  passingMarks: number;
  negativeMarking: boolean;
  randomizeQuestions: boolean;
  randomizeOptions: boolean;
  autoSubmit: boolean;
  requireWebcam: boolean;
  requireMicrophone: boolean;
  requireScreenShare: boolean;
  requireFullscreen: boolean;
  status: string;
  _count?: { questions: number; studentExams: number };
}

interface BatchItem {
  id: string;
  name: string;
  code: string;
}

export default function AdminExamsPage() {
  const [exams, setExams] = useState<ExamItem[]>([]);
  const [batches, setBatches] = useState<BatchItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [selectedExam, setSelectedExam] = useState<(ExamItem & { questions?: QuestionItem[] }) | null>(null);
  const [assignBatchId, setAssignBatchId] = useState("");
  const [message, setMessage] = useState("");

  // Create exam form state
  const [form, setForm] = useState({
    title: "",
    code: "",
    description: "",
    instructions: "Keep webcam, microphone, and entire-screen sharing active at all times.",
    durationMinutes: 60,
    startTime: new Date().toISOString().slice(0, 16),
    endTime: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 16),
    negativeMarking: false,
    randomizeQuestions: false,
    randomizeOptions: false,
    autoSubmit: true,
    requireWebcam: true,
    requireMicrophone: true,
    requireScreenShare: true,
    requireFullscreen: true,
    maxTabViolations: 5,
    awaySnapshotSeconds: 25,
    publishResults: true,
    status: "ACTIVE",
    assignTarget: "ALL",
  });

  // New question state
  const [qForm, setQForm] = useState({
    type: "MCQ",
    prompt: "",
    imageUrl: "",
    marks: 5,
    negativeMarks: 0,
    correctNumerical: "",
    codeLanguage: "typescript",
    codeStarter: "// Write your solution here\n",
    options: [
      { label: "", imageUrl: "", isCorrect: true },
      { label: "", imageUrl: "", isCorrect: false },
      { label: "", imageUrl: "", isCorrect: false },
      { label: "", imageUrl: "", isCorrect: false },
    ],
  });

  function readImageFile(file: File | undefined, onLoaded: (dataUrl: string) => void) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") onLoaded(reader.result);
    };
    reader.readAsDataURL(file);
  }

  async function loadData() {
    setLoading(true);
    const [exRes, bRes] = await Promise.all([
      fetch("/api/admin/exams"),
      fetch("/api/admin/batches"),
    ]);
    if (exRes.ok) {
      const d = await exRes.json();
      setExams(d.exams || []);
    }
    if (bRes.ok) {
      const b = await bRes.json();
      setBatches(b.batches || []);
    }
    setLoading(false);
  }

  useEffect(() => {
    loadData();
  }, []);

  async function openExamDetail(id: string) {
    const res = await fetch(`/api/admin/exams/${id}`);
    if (res.ok) {
      const d = await res.json();
      setSelectedExam(d.exam);
    }
  }

  async function handleCreateExam(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/admin/exams", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...form,
        durationMinutes: Number(form.durationMinutes),
        startTime: new Date(form.startTime).toISOString(),
        endTime: new Date(form.endTime).toISOString(),
      }),
    });
    if (res.ok) {
      setShowCreate(false);
      setMessage("Examination created successfully.");
      loadData();
    }
  }

  async function handleDuplicate(id: string) {
    const res = await fetch(`/api/admin/exams/${id}/duplicate`, { method: "POST" });
    if (res.ok) {
      setMessage("Examination duplicated.");
      loadData();
    }
  }

  async function handleDelete(id: string) {
    if (!confirm("Delete this examination and all associated questions?")) return;
    const res = await fetch(`/api/admin/exams/${id}`, { method: "DELETE" });
    if (res.ok) {
      if (selectedExam?.id === id) setSelectedExam(null);
      setMessage("Examination deleted.");
      loadData();
    }
  }

  async function handleStatusChange(id: string, status: string) {
    await fetch(`/api/admin/exams/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    loadData();
    if (selectedExam?.id === id) openExamDetail(id);
  }

  async function handleAddQuestion(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedExam) return;
    const payload: Record<string, unknown> = {
      type: qForm.type,
      prompt: qForm.prompt,
      imageUrl: qForm.imageUrl || undefined,
      marks: Number(qForm.marks),
      negativeMarks: Number(qForm.negativeMarks),
    };
    if (qForm.type === "MCQ" || qForm.type === "MULTI_SELECT") {
      payload.options = qForm.options.filter((o) => o.label.trim() !== "" || o.imageUrl !== "");
    } else if (qForm.type === "NUMERICAL") {
      payload.correctNumerical = Number(qForm.correctNumerical);
    } else if (qForm.type === "CODE") {
      payload.codeLanguage = qForm.codeLanguage;
      payload.codeStarter = qForm.codeStarter;
    }

    const res = await fetch(`/api/admin/exams/${selectedExam.id}/questions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      setQForm({
        ...qForm,
        prompt: "",
        imageUrl: "",
        correctNumerical: "",
        options: qForm.options.map((o, idx) => ({ label: "", imageUrl: "", isCorrect: idx === 0 })),
      });
      openExamDetail(selectedExam.id);
      loadData();
    }
  }

  async function handleBulkQuestionUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !selectedExam) return;

    const processRows = async (rows: Record<string, string>[]) => {
      const questions = rows
        .filter((r) => r.prompt || r.Prompt)
        .map((r) => {
          const type = (r.type || r.Type || "MCQ").toUpperCase();
          const options = [r.optionA, r.optionB, r.optionC, r.optionD]
            .filter(Boolean)
            .map((label, idx) => ({
              label: String(label),
              isCorrect: String(r.correctIndex || "0")
                .split(",")
                .map((x) => x.trim())
                .includes(String(idx)),
            }));
          return {
            type,
            prompt: r.prompt || r.Prompt,
            marks: Number(r.marks || r.Marks || 2),
            negativeMarks: Number(r.negativeMarks || 0),
            correctNumerical: r.correctNumerical ? Number(r.correctNumerical) : undefined,
            options: options.length ? options : undefined,
          };
        });

      if (questions.length > 0) {
        await fetch(`/api/admin/exams/${selectedExam.id}/questions`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ questions }),
        });
        setMessage(`Imported ${questions.length} questions.`);
        openExamDetail(selectedExam.id);
        loadData();
      }
    };

    if (file.name.toLowerCase().endsWith(".pdf")) {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(`/api/admin/exams/${selectedExam.id}/import-pdf`, {
        method: "POST",
        body: fd,
      });
      const d = await res.json();
      if (res.ok) {
        setMessage(
          `Imported ${d.importedCount} question(s) from PDF (${d.method === "gemini-ai" ? "Gemini AI" : "Local Parser"}).`
        );
        openExamDetail(selectedExam.id);
        loadData();
      } else {
        setMessage(d.error || "Failed to import PDF.");
      }
      e.target.value = "";
      return;
    }

    if (file.name.endsWith(".csv")) {
      Papa.parse<Record<string, string>>(file, {
        header: true,
        complete: (res) => processRows(res.data),
      });
    } else {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf);
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<Record<string, string>>(sheet);
      await processRows(rows);
    }
  }

  async function handleAssignBatch() {
    if (!selectedExam || !assignBatchId) return;
    const res = await fetch(`/api/admin/exams/${selectedExam.id}/assign`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ batchId: assignBatchId }),
    });
    if (res.ok) {
      const d = await res.json();
      setMessage(`Assigned exam to ${d.assignedCount} student(s) in batch.`);
      loadData();
    }
  }

  async function handleAssignAll() {
    if (!selectedExam) return;
    const res = await fetch(`/api/admin/exams/${selectedExam.id}/assign`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ assignAll: true }),
    });
    if (res.ok) {
      const d = await res.json();
      setMessage(`Assigned exam to all ${d.assignedCount} student(s).`);
      loadData();
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Examination Management</h1>
          <p className="text-xs text-[var(--muted-foreground)]">
            Create assessments, configure proctoring rules, import questions, and assign batches.
          </p>
        </div>
        <Button onClick={() => setShowCreate(true)}>
          <Plus className="h-4 w-4" /> Create Examination
        </Button>
      </div>

      {message && (
        <div className="flex items-center justify-between rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-400">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4" /> {message}
          </span>
          <button onClick={() => setMessage("")}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Create Exam Modal */}
      {showCreate && (
        <Card className="p-6 border-indigo-500/40">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold">New Examination Configuration</h2>
            <button onClick={() => setShowCreate(false)}>
              <X className="h-4 w-4 text-[var(--muted-foreground)]" />
            </button>
          </div>
          <form onSubmit={handleCreateExam} className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium">Title</label>
              <Input
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="Operating Systems Final"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Exam Code</label>
              <Input
                required
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
                placeholder="OS-301-FINAL"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Duration (Minutes)</label>
              <Input
                type="number"
                min={1}
                value={form.durationMinutes}
                onChange={(e) => setForm({ ...form, durationMinutes: Number(e.target.value) })}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Initial Status</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
                className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 text-sm"
              >
                <option value="ACTIVE">ACTIVE</option>
                <option value="SCHEDULED">SCHEDULED</option>
                <option value="DRAFT">DRAFT</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Max Tab Violations (Auto-Submit)</label>
              <Input
                type="number"
                min={1}
                max={50}
                value={form.maxTabViolations}
                onChange={(e) => setForm({ ...form, maxTabViolations: Number(e.target.value) })}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Away Snapshot Interval (sec)</label>
              <Input
                type="number"
                min={10}
                max={300}
                value={form.awaySnapshotSeconds}
                onChange={(e) => setForm({ ...form, awaySnapshotSeconds: Number(e.target.value) })}
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium">Assign To Students</label>
              <select
                value={form.assignTarget}
                onChange={(e) => setForm({ ...form, assignTarget: e.target.value })}
                className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 text-sm"
              >
                <option value="ALL">All Registered Students (Immediate)</option>
                {batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    Batch: {b.name} ({b.code})
                  </option>
                ))}
                <option value="NONE">Do Not Assign Yet (Assign Manually Later)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Start Time</label>
              <Input
                type="datetime-local"
                value={form.startTime}
                onChange={(e) => setForm({ ...form, startTime: e.target.value })}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">End Time</label>
              <Input
                type="datetime-local"
                value={form.endTime}
                onChange={(e) => setForm({ ...form, endTime: e.target.value })}
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium">Instructions</label>
              <Textarea
                rows={2}
                value={form.instructions}
                onChange={(e) => setForm({ ...form, instructions: e.target.value })}
              />
            </div>
            <div className="sm:col-span-2 flex flex-wrap gap-4 text-xs">
              {[
                { key: "requireWebcam", label: "Require Webcam" },
                { key: "requireMicrophone", label: "Require Microphone" },
                { key: "requireScreenShare", label: "Require Screen Share" },
                { key: "requireFullscreen", label: "Require Fullscreen" },
                { key: "randomizeQuestions", label: "Randomize Questions" },
                { key: "randomizeOptions", label: "Randomize Options" },
                { key: "negativeMarking", label: "Negative Marking" },
                { key: "autoSubmit", label: "Auto-Submit on Timeout" },
              ].map((opt) => (
                <label key={opt.key} className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(form[opt.key as keyof typeof form])}
                    onChange={(e) => setForm({ ...form, [opt.key]: e.target.checked })}
                  />
                  {opt.label}
                </label>
              ))}
            </div>
            <div className="sm:col-span-2 flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setShowCreate(false)}>
                Cancel
              </Button>
              <Button type="submit">Create Examination</Button>
            </div>
          </form>
        </Card>
      )}

      {/* Exams Table */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--border)] bg-[var(--muted)]/50 text-[var(--muted-foreground)]">
              <tr>
                <th className="px-4 py-3 font-medium">Examination</th>
                <th className="px-4 py-3 font-medium">Window</th>
                <th className="px-4 py-3 font-medium">Duration</th>
                <th className="px-4 py-3 font-medium">Questions</th>
                <th className="px-4 py-3 font-medium">Assigned</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center text-[var(--muted-foreground)]">
                    Loading examinations...
                  </td>
                </tr>
              ) : (
                exams.map((exam) => (
                  <tr key={exam.id} className="hover:bg-[var(--muted)]/30">
                    <td className="px-4 py-3">
                      <div className="font-medium text-sm">{exam.title}</div>
                      <div className="text-[11px] text-[var(--muted-foreground)]">{exam.code}</div>
                    </td>
                    <td className="px-4 py-3 text-[var(--muted-foreground)]">
                      {formatDateTime(exam.startTime)} → {formatDateTime(exam.endTime)}
                    </td>
                    <td className="px-4 py-3">{exam.durationMinutes} min</td>
                    <td className="px-4 py-3">{exam._count?.questions ?? 0}</td>
                    <td className="px-4 py-3">{exam._count?.studentExams ?? 0}</td>
                    <td className="px-4 py-3">
                      <select
                        value={exam.status}
                        onChange={(e) => handleStatusChange(exam.id, e.target.value)}
                        className="rounded border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-xs"
                      >
                        <option value="DRAFT">DRAFT</option>
                        <option value="SCHEDULED">SCHEDULED</option>
                        <option value="ACTIVE">ACTIVE</option>
                        <option value="COMPLETED">COMPLETED</option>
                      </select>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Button size="sm" variant="outline" onClick={() => openExamDetail(exam.id)}>
                          <Settings className="h-3.5 w-3.5" /> Configure
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          title="Duplicate"
                          onClick={() => handleDuplicate(exam.id)}
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          title="Delete"
                          onClick={() => handleDelete(exam.id)}
                          className="text-red-400 hover:text-red-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Selected Exam Question & Batch Drawer */}
      {selectedExam && (
        <Card className="p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border)] pb-4">
            <div>
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-indigo-400" />
                <h2 className="text-base font-semibold">{selectedExam.title}</h2>
                <Badge variant="info">{selectedExam.code}</Badge>
              </div>
              <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                Total Marks: {selectedExam.totalMarks} · Proctoring:{" "}
                {selectedExam.requireWebcam ? "Webcam " : ""}
                {selectedExam.requireMicrophone ? "Mic " : ""}
                {selectedExam.requireScreenShare ? "Screen" : ""}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={assignBatchId}
                onChange={(e) => setAssignBatchId(e.target.value)}
                className="h-8 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 text-xs"
              >
                <option value="">Select Batch to Assign...</option>
                {batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.code})
                  </option>
                ))}
              </select>
              <Button size="sm" variant="secondary" onClick={handleAssignBatch}>
                <UserPlus className="h-3.5 w-3.5" /> Assign Batch
              </Button>
              <Button size="sm" variant="primary" onClick={handleAssignAll}>
                <UserPlus className="h-3.5 w-3.5" /> Assign All Students
              </Button>
              <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 text-xs font-medium hover:bg-[var(--muted)]">
                <Upload className="h-3.5 w-3.5" /> Import CSV/Excel/PDF
                <input
                  type="file"
                  accept=".csv,.xlsx,.xls,.pdf"
                  className="hidden"
                  onChange={handleBulkQuestionUpload}
                />
              </label>
            </div>
          </div>

          {/* Existing Questions */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
              Questions ({selectedExam.questions?.length ?? 0})
            </h3>
            {selectedExam.questions?.map((q, idx) => (
              <div key={q.id} className="rounded-lg border border-[var(--border)] p-3.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">Q{idx + 1}.</span>
                    <Badge variant="outline">{q.type}</Badge>
                    <span className="text-[var(--muted-foreground)]">{q.marks} marks</span>
                  </div>
                  <button
                    onClick={async () => {
                      await fetch(`/api/admin/exams/${selectedExam.id}/questions?questionId=${q.id}`, {
                        method: "DELETE",
                      });
                      openExamDetail(selectedExam.id);
                      loadData();
                    }}
                    className="text-red-400 hover:underline cursor-pointer"
                  >
                    Remove
                  </button>
                </div>
                <p className="mt-1.5 text-sm">{q.prompt}</p>
                {q.imageUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={q.imageUrl}
                    alt="Question diagram"
                    className="mt-2 max-h-44 w-auto rounded border border-[var(--border)] bg-white p-1 object-contain"
                  />
                )}
                {q.options?.length > 0 && (
                  <ul className="mt-2 grid gap-1 sm:grid-cols-2">
                    {q.options.map((o, oi) => (
                      <li
                        key={oi}
                        className={`rounded px-2 py-1 space-y-1 ${
                          o.isCorrect ? "bg-emerald-500/15 text-emerald-400" : "bg-[var(--muted)]/40"
                        }`}
                      >
                        <div>
                          {o.label} {o.isCorrect ? "✓" : ""}
                        </div>
                        {o.imageUrl && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={o.imageUrl}
                            alt={o.label || "Option diagram"}
                            className="max-h-24 w-auto rounded border border-[var(--border)] bg-white p-0.5 object-contain"
                          />
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>

          {/* Add Question Form */}
          <form onSubmit={handleAddQuestion} className="rounded-lg border border-[var(--border)] bg-[var(--muted)]/20 p-4 space-y-3">
            <h3 className="text-xs font-semibold">Add New Question</h3>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-[11px] font-medium">Question Type</label>
                <select
                  value={qForm.type}
                  onChange={(e) => setQForm({ ...qForm, type: e.target.value })}
                  className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 text-xs"
                >
                  <option value="MCQ">Multiple Choice (MCQ)</option>
                  <option value="MULTI_SELECT">Multiple Select</option>
                  <option value="NUMERICAL">Numerical Answer</option>
                  <option value="DESCRIPTIVE">Descriptive</option>
                  <option value="CODE">Code-Based</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium">Marks</label>
                <Input
                  type="number"
                  min={1}
                  value={qForm.marks}
                  onChange={(e) => setQForm({ ...qForm, marks: Number(e.target.value) })}
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium">Negative Marks</label>
                <Input
                  type="number"
                  min={0}
                  step="0.5"
                  value={qForm.negativeMarks}
                  onChange={(e) => setQForm({ ...qForm, negativeMarks: Number(e.target.value) })}
                />
              </div>
            </div>
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="text-[11px] font-medium">Question Prompt</label>
                <label className="cursor-pointer text-[11px] text-indigo-400 hover:underline">
                  {qForm.imageUrl ? "Change Question Diagram" : "+ Attach Question Diagram"}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) =>
                      readImageFile(e.target.files?.[0], (dataUrl) =>
                        setQForm({ ...qForm, imageUrl: dataUrl })
                      )
                    }
                  />
                </label>
              </div>
              <Textarea
                required
                rows={2}
                value={qForm.prompt}
                onChange={(e) => setQForm({ ...qForm, prompt: e.target.value })}
                placeholder="Enter question text..."
              />
              {qForm.imageUrl && (
                <div className="mt-2 flex items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={qForm.imageUrl}
                    alt="Question preview"
                    className="max-h-28 rounded border border-[var(--border)] bg-white p-1 object-contain"
                  />
                  <button
                    type="button"
                    onClick={() => setQForm({ ...qForm, imageUrl: "" })}
                    className="text-xs text-red-400 hover:underline"
                  >
                    Remove diagram
                  </button>
                </div>
              )}
            </div>

            {(qForm.type === "MCQ" || qForm.type === "MULTI_SELECT") && (
              <div className="grid gap-2 sm:grid-cols-2">
                {qForm.options.map((opt, idx) => (
                  <div key={idx} className="space-y-1">
                    <div className="flex items-center gap-2">
                      <input
                        type={qForm.type === "MCQ" ? "radio" : "checkbox"}
                        name="correctOpt"
                        checked={opt.isCorrect}
                        onChange={() => {
                          const updated = qForm.options.map((o, i) =>
                            qForm.type === "MCQ"
                              ? { ...o, isCorrect: i === idx }
                              : i === idx
                              ? { ...o, isCorrect: !o.isCorrect }
                              : o
                          );
                          setQForm({ ...qForm, options: updated });
                        }}
                      />
                      <Input
                        placeholder={`Option ${idx + 1}`}
                        value={opt.label}
                        onChange={(e) => {
                          const updated = [...qForm.options];
                          updated[idx] = { ...updated[idx], label: e.target.value };
                          setQForm({ ...qForm, options: updated });
                        }}
                      />
                      <label className="shrink-0 cursor-pointer rounded border border-[var(--border)] px-2 py-1.5 text-[10px] hover:bg-[var(--muted)]">
                        {opt.imageUrl ? "Img ✓" : "+Img"}
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) =>
                            readImageFile(e.target.files?.[0], (dataUrl) => {
                              const updated = [...qForm.options];
                              updated[idx] = { ...updated[idx], imageUrl: dataUrl };
                              setQForm({ ...qForm, options: updated });
                            })
                          }
                        />
                      </label>
                    </div>
                    {opt.imageUrl && (
                      <div className="flex items-center gap-2 pl-6">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={opt.imageUrl}
                          alt={`Option ${idx + 1}`}
                          className="h-12 rounded border border-[var(--border)] bg-white p-0.5 object-contain"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const updated = [...qForm.options];
                            updated[idx] = { ...updated[idx], imageUrl: "" };
                            setQForm({ ...qForm, options: updated });
                          }}
                          className="text-[10px] text-red-400 hover:underline"
                        >
                          Remove
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {qForm.type === "NUMERICAL" && (
              <div>
                <label className="mb-1 block text-[11px] font-medium">Expected Numerical Value</label>
                <Input
                  type="number"
                  step="any"
                  required
                  value={qForm.correctNumerical}
                  onChange={(e) => setQForm({ ...qForm, correctNumerical: e.target.value })}
                />
              </div>
            )}

            {qForm.type === "CODE" && (
              <div className="grid gap-2 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-medium">Language</label>
                  <Input
                    value={qForm.codeLanguage}
                    onChange={(e) => setQForm({ ...qForm, codeLanguage: e.target.value })}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium">Starter Code</label>
                  <Textarea
                    rows={2}
                    value={qForm.codeStarter}
                    onChange={(e) => setQForm({ ...qForm, codeStarter: e.target.value })}
                  />
                </div>
              </div>
            )}

            <div className="flex justify-end">
              <Button type="submit" size="sm">
                <Plus className="h-3.5 w-3.5" /> Add Question
              </Button>
            </div>
          </form>
        </Card>
      )}
    </div>
  );
}
