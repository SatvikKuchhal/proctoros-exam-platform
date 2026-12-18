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

  // Supports both single question object and { questions: [...] } for bulk CSV/Excel import
  const items = Array.isArray(body.questions) ? body.questions : [body];

  const existingCount = await prisma.question.count({ where: { examinationId: id } });

  const created = [];
  for (let i = 0; i < items.length; i++) {
    const q = items[i];
    const question = await prisma.question.create({
      data: {
        examinationId: id,
        type: q.type || "MCQ",
        prompt: q.prompt,
        imageUrl: q.imageUrl || null,
        codeLanguage: q.codeLanguage || null,
        codeStarter: q.codeStarter || null,
        marks: Number(q.marks ?? 1),
        negativeMarks: Number(q.negativeMarks ?? 0),
        orderIndex: existingCount + i,
        explanation: q.explanation || null,
        correctNumerical: q.correctNumerical !== undefined && q.correctNumerical !== "" ? Number(q.correctNumerical) : null,
        numericalTolerance: Number(q.numericalTolerance ?? 0.01),
        options: Array.isArray(q.options)
          ? {
              create: q.options.map((opt: { label: string; imageUrl?: string; isCorrect: boolean }, idx: number) => ({
                label: opt.label,
                imageUrl: opt.imageUrl || null,
                isCorrect: Boolean(opt.isCorrect),
                orderIndex: idx,
              })),
            }
          : undefined,
      },
      include: { options: true },
    });
    created.push(question);
  }

  // Recalculate exam totalMarks
  const agg = await prisma.question.aggregate({
    where: { examinationId: id },
    _sum: { marks: true },
  });
  await prisma.examination.update({
    where: { id },
    data: { totalMarks: agg._sum.marks ?? 0 },
  });

  return NextResponse.json({ questions: created }, { status: 201 });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await requireAdmin(req, "exams:write");
  if ("error" in guard) return guard.error;

  const { id } = await params;
  const questionId = req.nextUrl.searchParams.get("questionId");
  if (!questionId) {
    return NextResponse.json({ error: "questionId is required" }, { status: 400 });
  }

  await prisma.question.delete({ where: { id: questionId } });

  const agg = await prisma.question.aggregate({
    where: { examinationId: id },
    _sum: { marks: true },
  });
  await prisma.examination.update({
    where: { id },
    data: { totalMarks: agg._sum.marks ?? 0 },
  });

  return NextResponse.json({ ok: true });
}
