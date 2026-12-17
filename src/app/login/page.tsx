"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ShieldCheck, Lock, Mail, ArrowRight, AlertCircle } from "lucide-react";
import { Button, Card, Input } from "@/components/ui/primitives";
import { ThemeToggle } from "@/components/theme-toggle";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Sign in failed");
        setLoading(false);
        return;
      }

      if (data.user.role === "STUDENT") {
        router.push("/student");
      } else {
        router.push("/admin");
      }
      router.refresh();
    } catch {
      setError("Network error while signing in.");
      setLoading(false);
    }
  }

  function fillDemo(demoEmail: string, demoPass: string) {
    setEmail(demoEmail);
    setPassword(demoPass);
    setError("");
  }

  return (
    <div className="flex min-h-screen flex-col justify-center bg-[var(--background)] px-4 py-12">
      <div className="fixed right-5 top-5">
        <ThemeToggle />
      </div>

      <div className="mx-auto w-full max-w-md">
        <Link href="/" className="mb-8 flex items-center justify-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600 text-white">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <span className="text-xl font-semibold tracking-tight">ProctorOS</span>
        </Link>

        <Card className="p-6 sm:p-8">
          <div className="mb-6">
            <h1 className="text-lg font-semibold">Sign in to your account</h1>
            <p className="mt-1 text-xs text-[var(--muted-foreground)]">
              Access your Student Examination Portal or Admin Monitoring Console.
            </p>
          </div>

          {error && (
            <div className="mb-4 flex items-center gap-2 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-400">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium">Email Address</label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--muted-foreground)]" />
                <Input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@institution.edu"
                  className="pl-9"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium">Password</label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--muted-foreground)]" />
                <Input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="pl-9"
                />
              </div>
            </div>

            <Button type="submit" disabled={loading} className="w-full" size="lg">
              {loading ? "Signing in..." : "Sign in"}
              <ArrowRight className="h-4 w-4" />
            </Button>
          </form>

          {/* Demo Accounts */}
          <div className="mt-6 border-t border-[var(--border)] pt-5">
            <p className="mb-2.5 text-[11px] font-medium uppercase tracking-wider text-[var(--muted-foreground)]">
              Demo Credentials (Click to fill)
            </p>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => fillDemo("student@proctoros.edu", "Student@123")}
                className="rounded-lg border border-[var(--border)] bg-[var(--muted)]/50 px-2.5 py-2 text-left text-xs transition hover:border-indigo-500/50 cursor-pointer"
              >
                <div className="font-medium">Student</div>
                <div className="truncate text-[10px] text-[var(--muted-foreground)]">Aarav Sharma</div>
              </button>
              <button
                type="button"
                onClick={() => fillDemo("admin@proctoros.edu", "Admin@123")}
                className="rounded-lg border border-[var(--border)] bg-[var(--muted)]/50 px-2.5 py-2 text-left text-xs transition hover:border-indigo-500/50 cursor-pointer"
              >
                <div className="font-medium">Super Admin</div>
                <div className="truncate text-[10px] text-[var(--muted-foreground)]">Dr. Vance</div>
              </button>
              <button
                type="button"
                onClick={() => fillDemo("proctor@proctoros.edu", "Proctor@123")}
                className="rounded-lg border border-[var(--border)] bg-[var(--muted)]/50 px-2.5 py-2 text-left text-xs transition hover:border-indigo-500/50 cursor-pointer"
              >
                <div className="font-medium">Proctor</div>
                <div className="truncate text-[10px] text-[var(--muted-foreground)]">Priya Nair</div>
              </button>
            </div>
          </div>

          <p className="mt-5 text-center text-xs text-[var(--muted-foreground)]">
            New student?{" "}
            <Link href="/register" className="font-medium text-indigo-400 hover:underline">
              Register an account
            </Link>
          </p>
        </Card>
      </div>
    </div>
  );
}
