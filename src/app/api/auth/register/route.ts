import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  AUTH_COOKIE_NAME,
  hashPassword,
  recordAuditLog,
  signSessionToken,
} from "@/lib/auth";

const registerSchema = z.object({
  name: z.string().min(2).max(100),
  email: z.string().email(),
  password: z.string().min(6).max(100),
  studentCode: z.string().min(3).max(40).optional(),
  department: z.string().max(80).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const email = parsed.data.email.toLowerCase().trim();
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return NextResponse.json({ error: "An account with this email already exists." }, { status: 409 });
    }

    const studentRole = await prisma.role.findUnique({ where: { name: "STUDENT" } });
    if (!studentRole) {
      return NextResponse.json({ error: "Student role not configured." }, { status: 500 });
    }

    const studentCode =
      parsed.data.studentCode?.trim() ||
      `STU-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;

    const passwordHash = await hashPassword(parsed.data.password);
    const defaultBatch = await prisma.batch.findFirst();

    const user = await prisma.user.create({
      data: {
        email,
        name: parsed.data.name.trim(),
        passwordHash,
        roleId: studentRole.id,
        lastLoginAt: new Date(),
        student: {
          create: {
            studentCode,
            department: parsed.data.department?.trim() || "General Studies",
            batchId: defaultBatch?.id ?? null,
          },
        },
      },
      include: { student: true },
    });

    // Auto-assign any currently active or scheduled examinations so new students can test immediately
    const openExams = await prisma.examination.findMany({
      where: { status: { in: ["ACTIVE", "SCHEDULED"] } },
      select: { id: true, totalMarks: true },
    });

    if (user.student && openExams.length > 0) {
      await prisma.studentExamination.createMany({
        data: openExams.map((e) => ({
          studentId: user.student!.id,
          examinationId: e.id,
          status: "REGISTERED",
          totalMarks: e.totalMarks,
        })),
      });
    }

    const token = await signSessionToken({
      userId: user.id,
      email: user.email,
      name: user.name,
      role: "STUDENT",
      studentId: user.student?.id,
    });

    await recordAuditLog({
      actorId: user.id,
      action: "STUDENT_REGISTERED",
      targetType: "Student",
      targetId: user.student?.id,
      ipAddress: req.headers.get("x-forwarded-for") || "127.0.0.1",
    });

    const res = NextResponse.json(
      {
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          role: "STUDENT",
          studentId: user.student?.id,
          studentCode: user.student?.studentCode,
        },
      },
      { status: 201 }
    );

    res.cookies.set(AUTH_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.FORCE_HTTPS === "true",
      path: "/",
      maxAge: 60 * 60 * 8,
    });

    return res;
  } catch (err) {
    console.error("[Auth Register Error]", err);
    return NextResponse.json({ error: "Registration failed." }, { status: 500 });
  }
}
