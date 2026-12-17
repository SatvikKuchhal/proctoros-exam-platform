import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/api-guard";
import { prisma } from "@/lib/prisma";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await requireAuth(req, "student:exam");
  if ("error" in guard) return guard.error;

  const { id } = await params;
  const body = await req.json();
  const { questionId, selectedOptionIds, numericalAnswer, textAnswer, codeAnswer, isMarkedForReview } = body;

  const student = await prisma.student.findUnique({ where: { userId: guard.session.userId } });
  if (!student) return NextResponse.json({ error: "Student not found" }, { status: 404 });

  const studentExam = await prisma.studentExamination.findUnique({
    where: { studentId_examinationId: { studentId: student.id, examinationId: id } },
  });
  if (!studentExam || studentExam.status !== "IN_PROGRESS") {
    return NextResponse.json({ error: "Examination is not in progress" }, { status: 400 });
  }

  const answer = await prisma.answer.upsert({
    where: {
      studentExaminationId_questionId: {
        studentExaminationId: studentExam.id,
        questionId,
      },
    },
    update: {
      selectedOptionIds: selectedOptionIds !== undefined ? JSON.stringify(selectedOptionIds) : undefined,
      numericalAnswer: numericalAnswer !== undefined && numericalAnswer !== "" ? Number(numericalAnswer) : null,
      textAnswer: textAnswer !== undefined ? textAnswer : undefined,
      codeAnswer: codeAnswer !== undefined ? codeAnswer : undefined,
      isMarkedForReview: isMarkedForReview !== undefined ? Boolean(isMarkedForReview) : undefined,
      savedAt: new Date(),
    },
    create: {
      studentExaminationId: studentExam.id,
      questionId,
      selectedOptionIds: selectedOptionIds ? JSON.stringify(selectedOptionIds) : null,
      numericalAnswer: numericalAnswer !== undefined && numericalAnswer !== "" ? Number(numericalAnswer) : null,
      textAnswer: textAnswer ?? null,
      codeAnswer: codeAnswer ?? null,
      isMarkedForReview: Boolean(isMarkedForReview),
    },
  });

  return NextResponse.json({ answer });
}
