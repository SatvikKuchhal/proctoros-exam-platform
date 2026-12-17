import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/api-guard";
import { prisma } from "@/lib/prisma";
import { computeRiskAssessment } from "@/lib/risk-engine";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ studentExamId: string }> }
) {
  const guard = await requireAdmin(req, "forensics:read");
  if ("error" in guard) return guard.error;

  const { studentExamId } = await params;

  const studentExam = await prisma.studentExamination.findUnique({
    where: { id: studentExamId },
    include: {
      student: {
        include: {
          user: { select: { name: true, email: true, lastLoginAt: true } },
          batch: true,
        },
      },
      examination: {
        include: {
          questions: {
            include: { options: true },
            orderBy: { orderIndex: "asc" },
          },
        },
      },
      answers: true,
      sessions: {
        include: {
          deviceInfo: true,
          proctoringEvents: { orderBy: { timestamp: "asc" } },
          recordings: { orderBy: { capturedAt: "desc" } },
        },
        orderBy: { startedAt: "asc" },
      },
      riskAssessment: true,
      adminReview: {
        include: {
          reviewer: {
            include: { user: { select: { name: true, email: true } } },
          },
        },
      },
    },
  });

  if (!studentExam) {
    return NextResponse.json({ error: "Student examination record not found" }, { status: 404 });
  }

  // Flatten all events chronologically
  const allEvents = studentExam.sessions.flatMap((s) => s.proctoringEvents);
  allEvents.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

  // Recompute risk if not yet persisted or if session is active
  let riskAssessment = studentExam.riskAssessment;
  if (!riskAssessment && allEvents.length > 0) {
    const computed = computeRiskAssessment(allEvents);
    riskAssessment = await prisma.riskAssessment.create({
      data: {
        studentExaminationId: studentExam.id,
        overallScore: computed.overallScore,
        riskLevel: computed.riskLevel,
        indicatorsJson: JSON.stringify(computed.indicators),
        summary: computed.summary,
      },
    });
  }

  return NextResponse.json({
    forensics: {
      studentExam,
      timeline: allEvents,
      riskAssessment: riskAssessment
        ? {
            ...riskAssessment,
            indicators: JSON.parse(riskAssessment.indicatorsJson),
          }
        : null,
    },
  });
}
