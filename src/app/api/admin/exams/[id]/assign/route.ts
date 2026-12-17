import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/api-guard";
import { prisma } from "@/lib/prisma";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await requireAdmin(req, "exams:write");
  if ("error" in guard) return guard.error;

  const { id } = await params;
  const body = await req.json();
  const { studentIds, batchId, assignAll } = body as {
    studentIds?: string[];
    batchId?: string;
    assignAll?: boolean;
  };

  const exam = await prisma.examination.findUnique({ where: { id } });
  if (!exam) return NextResponse.json({ error: "Examination not found" }, { status: 404 });

  let targetStudentIds = studentIds ?? [];
  if (assignAll) {
    const allStudents = await prisma.student.findMany({ select: { id: true } });
    targetStudentIds = allStudents.map((s) => s.id);
  } else if (batchId) {
    const batchStudents = await prisma.student.findMany({
      where: { batchId },
      select: { id: true },
    });
    targetStudentIds = Array.from(new Set([...targetStudentIds, ...batchStudents.map((s) => s.id)]));
  }

  let assignedCount = 0;
  for (const sid of targetStudentIds) {
    try {
      await prisma.studentExamination.upsert({
        where: { studentId_examinationId: { studentId: sid, examinationId: id } },
        update: {},
        create: {
          studentId: sid,
          examinationId: id,
          status: "REGISTERED",
          totalMarks: exam.totalMarks,
        },
      });
      assignedCount++;
    } catch {
      // skip invalid
    }
  }

  return NextResponse.json({ assignedCount });
}
