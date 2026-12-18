import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/api-guard";
import { prisma } from "@/lib/prisma";
import { recordAuditLog } from "@/lib/auth";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await requireAdmin(req, "exams:write");
  if ("error" in guard) return guard.error;

  const { id } = await params;
  const source = await prisma.examination.findUnique({
    where: { id },
    include: {
      questions: {
        include: { options: true },
        orderBy: { orderIndex: "asc" },
      },
    },
  });

  if (!source) {
    return NextResponse.json({ error: "Source examination not found" }, { status: 404 });
  }

  let adminId = guard.session.adminId;
  if (!adminId) {
    const admin = await prisma.administrator.findFirst();
    adminId = admin!.id;
  }

  const copyCode = `${source.code}-COPY-${Math.floor(100 + Math.random() * 900)}`;

  const duplicated = await prisma.examination.create({
    data: {
      title: `${source.title} (Copy)`,
      code: copyCode,
      description: source.description,
      instructions: source.instructions,
      durationMinutes: source.durationMinutes,
      startTime: source.startTime,
      endTime: source.endTime,
      totalMarks: source.totalMarks,
      passingMarks: source.passingMarks,
      negativeMarking: source.negativeMarking,
      randomizeQuestions: source.randomizeQuestions,
      randomizeOptions: source.randomizeOptions,
      autoSubmit: source.autoSubmit,
      requireWebcam: source.requireWebcam,
      requireMicrophone: source.requireMicrophone,
      requireScreenShare: source.requireScreenShare,
      requireFullscreen: source.requireFullscreen,
      recordWebcam: source.recordWebcam,
      recordScreen: source.recordScreen,
      recordAudio: source.recordAudio,
      retentionDays: source.retentionDays,
      status: "DRAFT",
      createdById: adminId,
      questions: {
        create: source.questions.map((q) => ({
          type: q.type,
          prompt: q.prompt,
          imageUrl: q.imageUrl,
          codeLanguage: q.codeLanguage,
          codeStarter: q.codeStarter,
          marks: q.marks,
          negativeMarks: q.negativeMarks,
          orderIndex: q.orderIndex,
          explanation: q.explanation,
          correctNumerical: q.correctNumerical,
          numericalTolerance: q.numericalTolerance,
          options: {
            create: q.options.map((o) => ({
              label: o.label,
              imageUrl: o.imageUrl,
              isCorrect: o.isCorrect,
              orderIndex: o.orderIndex,
            })),
          },
        })),
      },
    },
  });

  await recordAuditLog({
    actorId: guard.session.userId,
    action: "EXAM_DUPLICATED",
    targetType: "Examination",
    targetId: duplicated.id,
    details: { sourceId: id },
  });

  return NextResponse.json({ exam: duplicated }, { status: 201 });
}
