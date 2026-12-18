import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/api-guard";
import { redis } from "@/lib/redis";

export async function POST(req: NextRequest) {
  const guard = await requireAdmin(req, "monitoring:write");
  if ("error" in guard) return guard.error;

  const { sessionId, message } = await req.json();
  if (!sessionId || !message?.trim()) {
    return NextResponse.json({ error: "sessionId and message are required" }, { status: 400 });
  }

  const warningPayload = {
    message: message.trim(),
    from: guard.session.name,
    timestamp: new Date().toISOString(),
  };

  await redis.set(`proctor:warn:${sessionId}`, JSON.stringify(warningPayload), "EX", 120);

  const io = (globalThis as unknown as { io?: { to: (r: string) => { emit: (e: string, p: unknown) => void } } }).io;
  if (io) {
    io.to(`session:${sessionId}`).emit("proctor:warning", warningPayload);
  }

  return NextResponse.json({ ok: true, warning: warningPayload });
}
