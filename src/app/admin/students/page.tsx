"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { UserPlus, Upload, Layers, ExternalLink, Download } from "lucide-react";
import Papa from "papaparse";
import { Badge, Button, Card, Input } from "@/components/ui/primitives";

interface StudentRow {
  id: string;
  studentCode: string;
  department?: string;
  user: { id: string; name: string; email: string; isActive: boolean; lastLoginAt?: string };
  batch?: { id: string; name: string; code: string } | null;
  studentExams: {
    id: string;
    status: string;
    score: number | null;
    totalMarks: number | null;
    examination: { id: string; title: string; code: string };
    riskAssessment?: { overallScore: number; riskLevel: string } | null;
  }[];
}

interface BatchItem {
  id: string;
  name: string;
  code: string;
  _count?: { students: number };
}

export default function AdminStudentsPage() {
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [batches, setBatches] = useState<BatchItem[]>([]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [studentCode, setStudentCode] = useState("");
  const [batchId, setBatchId] = useState("");
  const [batchName, setBatchName] = useState("");
  const [batchCode, setBatchCode] = useState("");
  const [notice, setNotice] = useState("");

  async function loadAll() {
    const [sRes, bRes] = await Promise.all([
      fetch("/api/admin/students"),
      fetch("/api/admin/batches"),
    ]);
    if (sRes.ok) {
      const d = await sRes.json();
      setStudents(d.students || []);
    }
    if (bRes.ok) {
      const b = await bRes.json();
      setBatches(b.batches || []);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function handleAddStudent(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/admin/students", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, email, studentCode, batchId: batchId || undefined }),
    });
    if (res.ok) {
      setName("");
      setEmail("");
      setStudentCode("");
      setNotice("Student added successfully (default password: Student@123).");
      loadAll();
    }
  }

  async function handleCreateBatch(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/admin/batches", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: batchName, code: batchCode }),
    });
    if (res.ok) {
      setBatchName("");
      setBatchCode("");
      setNotice("Batch created.");
      loadAll();
    }
  }

  function handleCsvImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    Papa.parse<Record<string, string>>(file, {
      header: true,
      complete: async (results) => {
        const list = results.data
          .filter((r) => r.email && r.name)
          .map((r) => ({
            name: r.name,
            email: r.email,
            studentCode: r.studentCode || r.code,
            department: r.department,
          }));
        const res = await fetch("/api/admin/students", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ students: list }),
        });
        if (res.ok) {
          const d = await res.json();
          setNotice(`Bulk imported ${d.createdCount} student(s).`);
          loadAll();
        }
      },
    });
  }

  function exportStudentsCsv() {
    const csv = Papa.unparse(
      students.map((s) => ({
        StudentCode: s.studentCode,
        Name: s.user.name,
        Email: s.user.email,
        Batch: s.batch?.code || "N/A",
        Department: s.department || "N/A",
        ExamsTaken: s.studentExams.length,
      }))
    );
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "students-report.csv";
    a.click();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Students &amp; Batches</h1>
          <p className="text-xs text-[var(--muted-foreground)]">
            Manage student rosters, bulk CSV imports, cohorts, and examination history.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 text-xs font-medium hover:bg-[var(--muted)]">
            <Upload className="h-3.5 w-3.5" /> Bulk Import CSV
            <input type="file" accept=".csv" className="hidden" onChange={handleCsvImport} />
          </label>
          <Button variant="outline" onClick={exportStudentsCsv}>
            <Download className="h-3.5 w-3.5" /> Export CSV
          </Button>
        </div>
      </div>

      {notice && (
        <div className="rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-4 py-2.5 text-xs text-indigo-400">
          {notice}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Add Student */}
        <Card className="p-5">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
            <UserPlus className="h-4 w-4 text-indigo-400" /> Add Individual Student
          </h2>
          <form onSubmit={handleAddStudent} className="grid gap-3 sm:grid-cols-2">
            <Input
              required
              placeholder="Full Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <Input
              required
              type="email"
              placeholder="Email Address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <Input
              placeholder="Student ID (e.g. STU-2026-010)"
              value={studentCode}
              onChange={(e) => setStudentCode(e.target.value)}
            />
            <select
              value={batchId}
              onChange={(e) => setBatchId(e.target.value)}
              className="h-9 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 text-xs"
            >
              <option value="">Assign Batch (Optional)</option>
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.code})
                </option>
              ))}
            </select>
            <div className="sm:col-span-2 flex justify-end">
              <Button type="submit" size="sm">
                Add Student
              </Button>
            </div>
          </form>
        </Card>

        {/* Create Batch */}
        <Card className="p-5">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
            <Layers className="h-4 w-4 text-cyan-400" /> Student Batches ({batches.length})
          </h2>
          <form onSubmit={handleCreateBatch} className="mb-4 flex gap-2">
            <Input
              required
              placeholder="Batch Name"
              value={batchName}
              onChange={(e) => setBatchName(e.target.value)}
            />
            <Input
              required
              placeholder="Code (e.g. CS-2026-C)"
              value={batchCode}
              onChange={(e) => setBatchCode(e.target.value)}
              className="w-40"
            />
            <Button type="submit" size="sm">
              Create
            </Button>
          </form>
          <div className="flex flex-wrap gap-2">
            {batches.map((b) => (
              <Badge key={b.id} variant="outline">
                {b.code} · {b._count?.students ?? 0} students
              </Badge>
            ))}
          </div>
        </Card>
      </div>

      {/* Students Table */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--border)] bg-[var(--muted)]/50 text-[var(--muted-foreground)]">
              <tr>
                <th className="px-4 py-3 font-medium">Student</th>
                <th className="px-4 py-3 font-medium">ID</th>
                <th className="px-4 py-3 font-medium">Batch</th>
                <th className="px-4 py-3 font-medium">Examination History &amp; Forensics</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {students.map((s) => (
                <tr key={s.id} className="hover:bg-[var(--muted)]/20">
                  <td className="px-4 py-3">
                    <div className="font-medium text-sm">{s.user.name}</div>
                    <div className="text-[11px] text-[var(--muted-foreground)]">{s.user.email}</div>
                  </td>
                  <td className="px-4 py-3 font-mono">{s.studentCode}</td>
                  <td className="px-4 py-3">
                    {s.batch ? <Badge variant="outline">{s.batch.code}</Badge> : "—"}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-2">
                      {s.studentExams.map((se) => (
                        <Link
                          key={se.id}
                          href={`/admin/forensics/${se.id}`}
                          className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--muted)]/40 px-2 py-1 text-[11px] hover:border-indigo-500/50"
                        >
                          <span className="font-medium">{se.examination.code}</span>
                          <span className="text-[var(--muted-foreground)]">({se.status})</span>
                          {se.score !== null && (
                            <span className="text-emerald-400">
                              {se.score}/{se.totalMarks}
                            </span>
                          )}
                          <ExternalLink className="h-3 w-3 text-indigo-400" />
                        </Link>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
