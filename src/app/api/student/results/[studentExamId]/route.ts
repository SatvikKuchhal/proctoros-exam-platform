import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/api-guard";
import { prisma } from "@/lib/prisma";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ studentExamId: string }> }
) {
  const guard = await requireAuth(req, "student:portal");
  if ("error" in guard) return guard.error;

  const { studentExamId } = await params;
  const student = await prisma.student.findUnique({ where: { userId: guard.session.userId } });
  if (!student) return NextResponse.json({ error: "Student not found" }, { status: 404 });

  const studentExam = await prisma.studentExamination.findUnique({
    where: { id: studentExamId },
    include: {
      examination: {
        include: {
          questions: {
            include: { options: { orderBy: { orderIndex: "asc" } } },
            orderBy: { orderIndex: "asc" },
          },
        },
      },
      answers: true,
    },
  });

  if (!studentExam || studentExam.studentId !== student.id) {
    return NextResponse.json({ error: "Result not found" }, { status: 404 });
  }

  if (!["SUBMITTED", "AUTO_SUBMITTED", "EVALUATED"].includes(studentExam.status)) {
    return NextResponse.json({ error: "Examination not yet submitted" }, { status: 400 });
  }

  if (!studentExam.examination.publishResults) {
    return NextResponse.json({ error: "Results have not been published by the instructor yet." }, { status: 403 });
  }

  return NextResponse.json({ studentExam });
}
