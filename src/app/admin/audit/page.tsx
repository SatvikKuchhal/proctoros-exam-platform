"use client";

import React, { useEffect, useState } from "react";
import { ScrollText } from "lucide-react";
import { Badge, Card } from "@/components/ui/primitives";
import { formatDateTime } from "@/lib/utils";

interface AuditEntry {
  id: string;
  action: string;
  targetType: string;
  targetId: string | null;
  ipAddress: string | null;
  createdAt: string;
  actor: { name: string; email: string } | null;
}

export default function AdminAuditPage() {
  const [logs, setLogs] = useState<AuditEntry[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/admin/audit-logs")
      .then(async (r) => {
        if (!r.ok) {
          const d = await r.json();
          setError(d.error || "Forbidden");
          return;
        }
        const d = await r.json();
        setLogs(d.logs || []);
      })
      .catch(() => setError("Failed to load audit logs"));
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-xl font-semibold tracking-tight">
          <ScrollText className="h-5 w-5 text-indigo-400" /> Security &amp; Audit Logs
        </h1>
        <p className="text-xs text-[var(--muted-foreground)]">
          Immutable trail of authentication, examination, and administrative review actions (Super Admin only).
        </p>
      </div>

      {error ? (
        <Card className="p-6 text-xs text-amber-400">{error}</Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--border)] bg-[var(--muted)]/50 text-[var(--muted-foreground)]">
                <tr>
                  <th className="px-4 py-3 font-medium">Timestamp</th>
                  <th className="px-4 py-3 font-medium">Actor</th>
                  <th className="px-4 py-3 font-medium">Action</th>
                  <th className="px-4 py-3 font-medium">Target</th>
                  <th className="px-4 py-3 font-medium">IP Address</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-[var(--muted)]/20">
                    <td className="px-4 py-3 font-mono text-[var(--muted-foreground)]">
                      {formatDateTime(log.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      {log.actor ? `${log.actor.name} (${log.actor.email})` : "System"}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant="outline">{log.action}</Badge>
                    </td>
                    <td className="px-4 py-3 text-[var(--muted-foreground)]">
                      {log.targetType} {log.targetId ? `#${log.targetId.slice(0, 8)}` : ""}
                    </td>
                    <td className="px-4 py-3 font-mono">{log.ipAddress || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
