"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Users,
  FileText,
  Activity,
  CheckCircle2,
  Clock,
  Eye,
  AlertTriangle,
  WifiOff,
  ArrowUpRight,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { Card, Badge } from "@/components/ui/primitives";
import { formatDateTime } from "@/lib/utils";

interface OverviewData {
  stats: {
    totalStudents: number;
    totalExams: number;
    activeExams: number;
    completedExams: number;
    upcomingExams: number;
    currentlyTaking: number;
    suspiciousStudents: number;
    technicalIssues: number;
  };
  riskChart: { name: string; value: number; color: string }[];
  activityChart: { category: string; events: number }[];
  recentNotifications: {
    id: string;
    title: string;
    message: string;
    severity: string;
    createdAt: string;
  }[];
  recentExams: {
    id: string;
    title: string;
    code: string;
    status: string;
    durationMinutes: number;
    _count: { questions: number; studentExams: number };
  }[];
}

export default function AdminOverviewPage() {
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/admin/overview")
      .then((r) => r.json())
      .then((d) => {
        setData(d);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  if (loading || !data) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-56 animate-pulse rounded bg-[var(--muted)]" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-xl bg-[var(--muted)]" />
          ))}
        </div>
      </div>
    );
  }

  const { stats } = data;
  const kpis = [
    { label: "Total Students", value: stats.totalStudents, icon: Users, color: "text-indigo-400" },
    { label: "Total Examinations", value: stats.totalExams, icon: FileText, color: "text-cyan-400" },
    { label: "Active Exams", value: stats.activeExams, icon: Activity, color: "text-emerald-400" },
    { label: "Completed Exams", value: stats.completedExams, icon: CheckCircle2, color: "text-slate-400" },
    { label: "Upcoming Exams", value: stats.upcomingExams, icon: Clock, color: "text-violet-400" },
    { label: "Currently Taking", value: stats.currentlyTaking, icon: Eye, color: "text-emerald-400" },
    { label: "Flagged Sessions", value: stats.suspiciousStudents, icon: AlertTriangle, color: "text-amber-400" },
    { label: "Technical Issues", value: stats.technicalIssues, icon: WifiOff, color: "text-red-400" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Examination Control Center</h1>
          <p className="text-xs text-[var(--muted-foreground)]">
            Real-time overview of active assessments, student telemetry, and AI risk signals.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/admin/monitoring"
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-500"
          >
            Open Live Monitoring <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {/* 8 KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpis.map((k) => (
          <Card key={k.label} className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[var(--muted-foreground)]">{k.label}</span>
              <k.icon className={`h-4 w-4 ${k.color}`} />
            </div>
            <div className="mt-2 text-2xl font-bold tracking-tight">{k.value}</div>
          </Card>
        ))}
      </div>

      {/* Charts */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-2">
          <h2 className="mb-4 text-sm font-semibold">Proctoring Events by Category</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.activityChart.length ? data.activityChart : [{ category: "SYSTEM", events: 0 }]}>
                <XAxis dataKey="category" stroke="#71717a" fontSize={11} />
                <YAxis stroke="#71717a" fontSize={11} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "var(--card)",
                    borderColor: "var(--border)",
                    borderRadius: "8px",
                    fontSize: "12px",
                  }}
                />
                <Bar dataKey="events" fill="#6366f1" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="mb-4 text-sm font-semibold">AI Risk Distribution</h2>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data.riskChart}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={45}
                  outerRadius={75}
                  paddingAngle={4}
                >
                  {data.riskChart.map((entry, idx) => (
                    <Cell key={idx} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 flex justify-center gap-4 text-xs">
            {data.riskChart.map((r) => (
              <div key={r.name} className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: r.color }} />
                <span className="text-[var(--muted-foreground)]">
                  {r.name}: <strong className="text-[var(--foreground)]">{r.value}</strong>
                </span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Bottom Grid: Recent Exams & Notifications */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold">Recent Examinations</h2>
            <Link href="/admin/exams" className="text-xs text-indigo-400 hover:underline">
              Manage all
            </Link>
          </div>
          <div className="space-y-3">
            {data.recentExams.map((exam) => (
              <div
                key={exam.id}
                className="flex items-center justify-between rounded-lg border border-[var(--border)] p-3"
              >
                <div>
                  <div className="text-sm font-medium">{exam.title}</div>
                  <div className="text-xs text-[var(--muted-foreground)]">
                    {exam.code} · {exam.durationMinutes} min · {exam._count.questions} questions ·{" "}
                    {exam._count.studentExams} students
                  </div>
                </div>
                <Badge
                  variant={
                    exam.status === "ACTIVE"
                      ? "success"
                      : exam.status === "SCHEDULED"
                      ? "info"
                      : "default"
                  }
                >
                  {exam.status}
                </Badge>
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold">Recent Alerts &amp; Notifications</h2>
            <span className="text-xs text-[var(--muted-foreground)]">Latest 10</span>
          </div>
          <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
            {data.recentNotifications.length === 0 ? (
              <p className="text-xs text-[var(--muted-foreground)]">No notifications yet.</p>
            ) : (
              data.recentNotifications.map((n) => (
                <div key={n.id} className="rounded-lg border border-[var(--border)] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold">{n.title}</span>
                    <Badge
                      variant={
                        n.severity === "CRITICAL"
                          ? "danger"
                          : n.severity === "WARNING"
                          ? "warning"
                          : "info"
                      }
                    >
                      {n.severity}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-[var(--muted-foreground)]">{n.message}</p>
                  <p className="mt-1 text-[10px] text-[var(--muted-foreground)]">
                    {formatDateTime(n.createdAt)}
                  </p>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
