import Link from "next/link";
import { ShieldCheck, Eye, Activity, Lock, ArrowRight, CheckCircle2, Cpu, FileSpreadsheet } from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";

export default function HomePage() {
  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)]">
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[var(--background)]/80 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
              <ShieldCheck className="h-4.5 w-4.5" />
            </div>
            <span className="text-base font-semibold tracking-tight">ProctorOS</span>
            <span className="hidden rounded-full border border-[var(--border)] px-2 py-0.5 text-[11px] text-[var(--muted-foreground)] sm:inline-block">
              Enterprise Assessment Suite
            </span>
          </div>
          <div className="flex items-center gap-3">
            <ThemeToggle />
            <Link
              href="/login"
              className="rounded-lg px-3.5 py-1.5 text-sm font-medium text-[var(--muted-foreground)] transition hover:text-[var(--foreground)]"
            >
              Sign in
            </Link>
            <Link
              href="/register"
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-sm font-medium text-white transition hover:bg-indigo-500"
            >
              Student Register <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <main className="mx-auto max-w-7xl px-6 py-20">
        <div className="mx-auto max-w-3xl text-center">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3 py-1 text-xs font-medium text-indigo-400">
            <Cpu className="h-3.5 w-3.5" />
            Privacy-First AI Proctoring &amp; Live Examination Telemetry
          </div>
          <h1 className="text-4xl font-bold tracking-tight sm:text-6xl">
            High-integrity online exams,{" "}
            <span className="bg-gradient-to-r from-indigo-400 to-cyan-400 bg-clip-text text-transparent">
              verified in real time.
            </span>
          </h1>
          <p className="mt-5 text-base text-[var(--muted-foreground)] sm:text-lg">
            Conduct secure assessments with automated pre-exam hardware verification, browser &amp; media
            telemetry, live proctor grids, and transparent AI-assisted risk forensics.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
            <Link
              href="/login"
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-indigo-500"
            >
              Launch Portal <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/register"
              className="inline-flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--card)] px-5 py-2.5 text-sm font-medium transition hover:bg-[var(--muted)]"
            >
              Create Student Account
            </Link>
          </div>
        </div>

        {/* Feature Grid */}
        <div className="mt-20 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {[
            {
              icon: Eye,
              title: "Live Monitoring Grid",
              desc: "Real-time Socket.IO telemetry cards with Green/Yellow/Red status, webcam previews, mic/screen states, and instant alerts.",
            },
            {
              icon: Cpu,
              title: "AI-Assisted Risk Engine",
              desc: "Preliminary 0–100 risk scoring across face presence, multi-face, head pose, audio spikes, and tab switching—always human-reviewed.",
            },
            {
              icon: CheckCircle2,
              title: "9-Point Pre-Exam Check",
              desc: "Automated verification of camera, microphone, screen sharing, connectivity, and browser compatibility with explicit consent.",
            },
            {
              icon: Activity,
              title: "Forensic Event Timeline",
              desc: "Chronological session audit logs, device & network metadata, and evidence center with configurable retention policies.",
            },
            {
              icon: FileSpreadsheet,
              title: "5 Question Types & Bulk Import",
              desc: "MCQ, Multi-Select, Numerical, Descriptive, and Code questions with CSV/Excel import and PDF/Excel/CSV reporting.",
            },
            {
              icon: Lock,
              title: "Role-Based Security",
              desc: "Strict RBAC across Super Admin, Exam Admin, Proctor, and Student roles with encrypted sensitive fields and audit trails.",
            },
          ].map((f) => (
            <div
              key={f.title}
              className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-6 transition hover:border-indigo-500/40"
            >
              <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-500/10 text-indigo-400">
                <f.icon className="h-4.5 w-4.5" />
              </div>
              <h3 className="text-sm font-semibold">{f.title}</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--muted-foreground)]">{f.desc}</p>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
