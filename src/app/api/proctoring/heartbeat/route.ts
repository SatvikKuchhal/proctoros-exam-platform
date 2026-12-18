import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/api-guard";
import { prisma } from "@/lib/prisma";
import { redis } from "@/lib/redis";

export async function POST(req: NextRequest) {
  const guard = await requireAuth(req, "student:exam");
  if ("error" in guard) return guard.error;

  try {
    const payload = await req.json();
    if (!payload?.sessionId) {
      return NextResponse.json({ error: "sessionId required" }, { status: 400 });
    }

    const state = {
      ...payload,
      updatedAt: new Date().toISOString(),
    };

    await redis.set(`live:session:${payload.sessionId}`, JSON.stringify(state), "EX", 90);
    await prisma.examSession.update({
      where: { id: payload.sessionId },
      data: { lastHeartbeatAt: new Date() },
    });

    const warnRaw = await redis.get(`proctor:warn:${payload.sessionId}`);
    let warning = null;
    if (warnRaw) {
      warning = JSON.parse(warnRaw);
      await redis.del(`proctor:warn:${payload.sessionId}`);
    }

    return NextResponse.json({ ok: true, warning });
  } catch {
    return NextResponse.json({ error: "Heartbeat failed" }, { status: 500 });
  }
}
