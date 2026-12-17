import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/api-guard";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  const guard = await requireAuth(req, "student:portal");
  if ("error" in guard) return guard.error;

  const student = await prisma.student.findUnique({
    where: { userId: guard.session.userId },
    include: {
      user: { select: { name: true, email: true, avatarUrl: true, lastLoginAt: true } },
      batch: true,
      studentExams: {
        include: {
          examination: {
            include: {
              _count: { select: { questions: true } },
            },
          },
          adminReview: { select: { status: true } },
        },
        orderBy: { examination: { startTime: "asc" } },
      },
    },
  });

  if (!student) {
    return NextResponse.json({ error: "Student profile not found" }, { status: 404 });
  }

  return NextResponse.json({ student });
}
