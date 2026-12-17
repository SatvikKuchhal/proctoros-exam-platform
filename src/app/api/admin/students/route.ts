import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/api-guard";
import { prisma } from "@/lib/prisma";
import { hashPassword, recordAuditLog } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const guard = await requireAdmin(req, "students:read");
  if ("error" in guard) return guard.error;

  const students = await prisma.student.findMany({
    include: {
      user: { select: { id: true, name: true, email: true, isActive: true, lastLoginAt: true } },
      batch: true,
      studentExams: {
        include: {
          examination: { select: { id: true, title: true, code: true } },
          riskAssessment: { select: { overallScore: true, riskLevel: true } },
          adminReview: { select: { status: true } },
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ students });
}

export async function POST(req: NextRequest) {
  const guard = await requireAdmin(req, "students:write");
  if ("error" in guard) return guard.error;

  const body = await req.json();
  const items = Array.isArray(body.students) ? body.students : [body];

  const studentRole = await prisma.role.findUnique({ where: { name: "STUDENT" } });
  if (!studentRole) return NextResponse.json({ error: "STUDENT role missing" }, { status: 500 });

  const created = [];
  const errors: string[] = [];

  for (const item of items) {
    try {
      const email = String(item.email || "").toLowerCase().trim();
      const name = String(item.name || "").trim();
      if (!email || !name) {
        errors.push(`Skipped invalid entry: ${email || name}`);
        continue;
      }

      const existing = await prisma.user.findUnique({ where: { email } });
      if (existing) {
        errors.push(`Already exists: ${email}`);
        continue;
      }

      const passwordHash = await hashPassword(item.password || "Student@123");
      const studentCode =
        item.studentCode?.trim() ||
        `STU-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;

      const user = await prisma.user.create({
        data: {
          email,
          name,
          passwordHash,
          roleId: studentRole.id,
          student: {
            create: {
              studentCode,
              department: item.department || "General",
              batchId: item.batchId || null,
            },
          },
        },
        include: { student: { include: { batch: true } }, role: true },
      });

      created.push(user);
    } catch (e) {
      errors.push(`Error adding ${item.email}: ${(e as Error).message}`);
    }
  }

  await recordAuditLog({
    actorId: guard.session.userId,
    action: "STUDENTS_CREATED",
    targetType: "Student",
    details: { count: created.length },
  });

  return NextResponse.json({ createdCount: created.length, errors, students: created }, { status: 201 });
}
