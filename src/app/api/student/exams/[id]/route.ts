import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/api-guard";
import { prisma } from "@/lib/prisma";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await requireAuth(req, "student:exam");
  if ("error" in guard) return guard.error;

  const { id } = await params; // examinationId
  const student = await prisma.student.findUnique({
    where: { userId: guard.session.userId },
  });
  if (!student) {
    return NextResponse.json({ error: "Student profile not found" }, { status: 404 });
  }

  const studentExam = await prisma.studentExamination.findUnique({
    where: {
      studentId_examinationId: {
        studentId: student.id,
        examinationId: id,
      },
    },
    include: {
      examination: {
        include: {
          questions: {
            orderBy: { orderIndex: "asc" },
            select: {
              id: true,
              type: true,
              prompt: true,
              imageUrl: true,
              codeLanguage: true,
              codeStarter: true,
              marks: true,
              negativeMarks: true,
              orderIndex: true,
              options: {
                orderBy: { orderIndex: "asc" },
                select: {
                  id: true,
                  label: true,
                  imageUrl: true,
                  orderIndex: true,
                  // Explicitly omit isCorrect from student payload
                },
              },
            },
          },
        },
      },
      answers: true,
      sessions: {
        where: { status: "ACTIVE" },
        orderBy: { startedAt: "desc" },
        take: 1,
      },
    },
  });

  if (!studentExam) {
    return NextResponse.json({ error: "You are not registered for this examination." }, { status: 404 });
  }

  // Deterministic shuffle if randomizeQuestions / randomizeOptions is enabled
  let questions = [...studentExam.examination.questions];
  if (studentExam.examination.randomizeQuestions) {
    questions = questions.sort((a, b) => a.id.localeCompare(b.id));
  }
  if (studentExam.examination.randomizeOptions) {
    questions = questions.map((q) => ({
      ...q,
      options: [...q.options].sort((a, b) => a.id.localeCompare(b.id)),
    }));
  }

  const remainingSeconds = studentExam.startedAt
    ? Math.max(
        0,
        studentExam.examination.durationMinutes * 60 -
          Math.floor((Date.now() - new Date(studentExam.startedAt).getTime()) / 1000)
      )
    : studentExam.examination.durationMinutes * 60;

  return NextResponse.json({
    studentExam: {
      ...studentExam,
      examination: {
        ...studentExam.examination,
        questions,
      },
    },
    remainingSeconds,
  });
}
