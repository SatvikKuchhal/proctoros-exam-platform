"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import Papa from "papaparse";
import * as XLSX from "xlsx";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { Download, FileSpreadsheet, FileText } from "lucide-react";
import { Badge, Button, Card } from "@/components/ui/primitives";

interface ReportRow {
  id: string;
  studentName: string;
  studentCode: string;
  email: string;
  batch: string;
  examCode: string;
  examTitle: string;
  status: string;
  score: number;
  totalMarks: number;
  percentage: number;
  durationMinutes: number;
  suspiciousEvents: number;
  technicalIssues: number;
  riskScore: number;
  riskLevel: string;
  reviewStatus: string;
}

export default function AdminReportsPage() {
  const [rows, setRows] = useState<ReportRow[]>([]);

  useEffect(() => {
    fetch("/api/admin/reports")
      .then((r) => r.json())
      .then((d) => setRows(d.reports || []));
  }, []);

  function exportCsv() {
    const csv = Papa.unparse(rows);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "proctoros-exam-reports.csv";
    a.click();
  }

  function exportExcel() {
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Exam Reports");
    XLSX.writeFile(wb, "proctoros-exam-reports.xlsx");
  }

  function exportPdf() {
    const doc = new jsPDF({ orientation: "landscape" });
    doc.setFontSize(14);
    doc.text("ProctorOS — Examination Performance & Risk Analytics", 14, 16);
    autoTable(doc, {
      startY: 24,
      head: [
        [
          "Student",
          "ID",
          "Exam",
          "Status",
          "Score",
          "Duration",
          "Events",
          "Tech Issues",
          "AI Risk",
          "Review",
        ],
      ],
      body: rows.map((r) => [
        r.studentName,
        r.studentCode,
        r.examCode,
        r.status,
        `${r.score}/${r.totalMarks} (${r.percentage}%)`,
        `${r.durationMinutes}m`,
        r.suspiciousEvents,
        r.technicalIssues,
        `${r.riskScore} (${r.riskLevel})`,
        r.reviewStatus,
      ]),
    });
    doc.save("proctoros-exam-reports.pdf");
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Reports &amp; Analytics</h1>
          <p className="text-xs text-[var(--muted-foreground)]">
            Export examination performance, technical issues, AI risk assessments, and review statuses.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={exportCsv}>
            <Download className="h-3.5 w-3.5" /> CSV
          </Button>
          <Button variant="outline" size="sm" onClick={exportExcel}>
            <FileSpreadsheet className="h-3.5 w-3.5" /> Excel (.xlsx)
          </Button>
          <Button size="sm" onClick={exportPdf}>
            <FileText className="h-3.5 w-3.5" /> PDF Report
          </Button>
        </div>
      </div>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--border)] bg-[var(--muted)]/50 text-[var(--muted-foreground)]">
              <tr>
                <th className="px-4 py-3 font-medium">Student</th>
                <th className="px-4 py-3 font-medium">Exam</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Score</th>
                <th className="px-4 py-3 font-medium">Duration</th>
                <th className="px-4 py-3 font-medium">Suspicious / Tech</th>
                <th className="px-4 py-3 font-medium">AI Risk</th>
                <th className="px-4 py-3 font-medium">Review</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {rows.map((r) => (
                <tr key={r.id} className="hover:bg-[var(--muted)]/20">
                  <td className="px-4 py-3">
                    <Link href={`/admin/forensics/${r.id}`} className="font-medium hover:underline">
                      {r.studentName}
                    </Link>
                    <div className="text-[11px] text-[var(--muted-foreground)]">
                      {r.studentCode} · {r.batch}
                    </div>
                  </td>
                  <td className="px-4 py-3">{r.examCode}</td>
                  <td className="px-4 py-3">
                    <Badge variant="outline">{r.status}</Badge>
                  </td>
                  <td className="px-4 py-3 font-mono">
                    {r.score}/{r.totalMarks} ({r.percentage}%)
                  </td>
                  <td className="px-4 py-3">{r.durationMinutes} min</td>
                  <td className="px-4 py-3">
                    {r.suspiciousEvents} / {r.technicalIssues}
                  </td>
                  <td className="px-4 py-3">
                    <Badge
                      variant={
                        r.riskLevel === "HIGH"
                          ? "danger"
                          : r.riskLevel === "MEDIUM"
                          ? "warning"
                          : "success"
                      }
                    >
                      {r.riskScore} ({r.riskLevel})
                    </Badge>
                  </td>
                  <td className="px-4 py-3">{r.reviewStatus}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
