import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/api-guard";
import { prisma } from "@/lib/prisma";
import { recordAuditLog } from "@/lib/auth";

const gradeSchema = z.object({
  grades: z.array(
    z.object({
      answerId: z.string(),
      marksAwarded: z.number(),
      isCorrect: z.boolean().optional(),
    })
  ),
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ studentExamId: string }> }
) {
  const guard = await requireAdmin(req, "reviews:write");
  if ("error" in guard) return guard.error;

  const { studentExamId } = await params;
  const body = await req.json();
  const parsed = gradeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid grading payload" }, { status: 400 });
  }

  const se = await prisma.studentExamination.findUnique({
    where: { id: studentExamId },
    include: { examination: { select: { totalMarks: true } } },
  });
  if (!se) {
    return NextResponse.json({ error: "Student examination not found" }, { status: 404 });
  }

  for (const g of parsed.data.grades) {
    await prisma.answer.update({
      where: { id: g.answerId },
      data: {
        marksAwarded: g.marksAwarded,
        isCorrect: g.isCorrect ?? g.marksAwarded > 0,
      },
    });
  }

  const allAnswers = await prisma.answer.findMany({
    where: { studentExaminationId: studentExamId },
  });

  const totalScore = Math.max(
    0,
    Math.round(allAnswers.reduce((sum, a) => sum + (a.marksAwarded ?? 0), 0) * 100) / 100
  );
  const totalMarks = se.totalMarks || se.examination.totalMarks || 100;
  const percentage = Math.round((totalScore / totalMarks) * 10000) / 100;

  const updated = await prisma.studentExamination.update({
    where: { id: studentExamId },
    data: {
      score: totalScore,
      totalMarks,
      percentage,
      status: "EVALUATED",
    },
  });

  await recordAuditLog({
    actorId: guard.session.userId,
    action: "MANUAL_GRADING_SUBMITTED",
    targetType: "StudentExamination",
    targetId: studentExamId,
    details: { score: totalScore, percentage },
  });

  return NextResponse.json({ studentExam: updated });
}
