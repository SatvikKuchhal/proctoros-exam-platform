import { NextRequest, NextResponse } from "next/server";
import { AUTH_COOKIE_NAME, getSessionFromRequest, recordAuditLog } from "@/lib/auth";

export async function POST(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (session) {
    await recordAuditLog({
      actorId: session.userId,
      action: "LOGOUT",
      targetType: "User",
      targetId: session.userId,
      ipAddress: req.headers.get("x-forwarded-for") || "127.0.0.1",
    });
  }

  const res = NextResponse.json({ ok: true });
  res.cookies.set(AUTH_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return res;
}
