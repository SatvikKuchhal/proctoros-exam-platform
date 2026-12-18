import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { redis } from "@/lib/redis";
import {
  AUTH_COOKIE_NAME,
  RoleName,
  recordAuditLog,
  signSessionToken,
  verifyPassword,
} from "@/lib/auth";

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(4),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid email or password format." }, { status: 400 });
    }

    const { email, password } = parsed.data;
    const normalizedEmail = email.toLowerCase().trim();
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "127.0.0.1";
    const lockKey = `auth:fail:${normalizedEmail}:${ip}`;
    const failCountRaw = await redis.get(lockKey);
    const failCount = failCountRaw ? parseInt(failCountRaw, 10) : 0;
    if (failCount >= 5) {
      return NextResponse.json(
        { error: "Too many failed login attempts. Please try again in 15 minutes." },
        { status: 429 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      include: {
        role: true,
        student: true,
        administrator: true,
      },
    });

    if (!user || !user.isActive) {
      await redis.set(lockKey, String(failCount + 1), "EX", 900);
      return NextResponse.json({ error: "Invalid credentials." }, { status: 401 });
    }

    const valid = await verifyPassword(password, user.passwordHash);
    if (!valid) {
      await redis.set(lockKey, String(failCount + 1), "EX", 900);
      await recordAuditLog({
        actorId: user.id,
        action: "LOGIN_FAILED",
        targetType: "User",
        targetId: user.id,
        ipAddress: ip,
      });
      return NextResponse.json({ error: "Invalid credentials." }, { status: 401 });
    }

    await redis.del(lockKey);

    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const roleName = user.role.name as RoleName;
    const token = await signSessionToken({
      userId: user.id,
      email: user.email,
      name: user.name,
      role: roleName,
      studentId: user.student?.id,
      adminId: user.administrator?.id,
    });

    await recordAuditLog({
      actorId: user.id,
      action: "LOGIN_SUCCESS",
      targetType: "User",
      targetId: user.id,
      details: { role: roleName },
      ipAddress: req.headers.get("x-forwarded-for") || "127.0.0.1",
    });

    const res = NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: roleName,
        studentId: user.student?.id,
        studentCode: user.student?.studentCode,
        adminId: user.administrator?.id,
      },
    });

    res.cookies.set(AUTH_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.FORCE_HTTPS === "true",
      path: "/",
      maxAge: 60 * 60 * 8,
    });

    return res;
  } catch (err) {
    console.error("[Auth Login Error]", err);
    return NextResponse.json({ error: "Authentication service error." }, { status: 500 });
  }
}
