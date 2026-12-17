import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/api-guard";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  const guard = await requireAdmin(req, "recordings:read");
  if ("error" in guard) return guard.error;

  const [recordings, flaggedSessions] = await Promise.all([
    prisma.recording.findMany({
      include: {
        examSession: {
          include: {
            studentExamination: {
              include: {
                student: { include: { user: { select: { name: true, email: true } } } },
                examination: { select: { title: true, code: true, retentionDays: true } },
              },
            },
          },
        },
      },
      orderBy: { capturedAt: "desc" },
      take: 100,
    }),
    prisma.studentExamination.findMany({
      where: {
        status: { in: ["SUBMITTED", "AUTO_SUBMITTED", "EVALUATED", "IN_PROGRESS"] },
      },
      include: {
        student: { include: { user: { select: { name: true, email: true } }, batch: true } },
        examination: { select: { id: true, title: true, code: true, retentionDays: true } },
        riskAssessment: true,
        adminReview: true,
        sessions: {
          include: {
            _count: { select: { proctoringEvents: true, recordings: true } },
          },
        },
      },
      orderBy: { assignedAt: "desc" },
      take: 50,
    }),
  ]);

  return NextResponse.json({ recordings, sessions: flaggedSessions });
}
