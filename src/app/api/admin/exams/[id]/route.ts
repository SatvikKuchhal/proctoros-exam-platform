import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/api-guard";
import { prisma } from "@/lib/prisma";
import { recordAuditLog } from "@/lib/auth";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await requireAdmin(req, "exams:read");
  if ("error" in guard) return guard.error;

  const { id } = await params;
  const exam = await prisma.examination.findUnique({
    where: { id },
    include: {
      questions: {
        include: { options: { orderBy: { orderIndex: "asc" } } },
        orderBy: { orderIndex: "asc" },
      },
      studentExams: {
        include: {
          student: {
            include: {
              user: { select: { name: true, email: true } },
              batch: true,
            },
          },
          riskAssessment: true,
          adminReview: true,
        },
      },
    },
  });

  if (!exam) {
    return NextResponse.json({ error: "Examination not found" }, { status: 404 });
  }

  return NextResponse.json({ exam });
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await requireAdmin(req, "exams:write");
  if ("error" in guard) return guard.error;

  const { id } = await params;
  const body = await req.json();

  const updateData: Record<string, unknown> = { ...body };
  if (typeof body.startTime === "string") updateData.startTime = new Date(body.startTime);
  if (typeof body.endTime === "string") updateData.endTime = new Date(body.endTime);

  const exam = await prisma.examination.update({
    where: { id },
    data: updateData,
  });

  await recordAuditLog({
    actorId: guard.session.userId,
    action: "EXAM_UPDATED",
    targetType: "Examination",
    targetId: id,
  });

  return NextResponse.json({ exam });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await requireAdmin(req, "exams:delete");
  if ("error" in guard) return guard.error;

  const { id } = await params;
  await prisma.examination.delete({ where: { id } });

  await recordAuditLog({
    actorId: guard.session.userId,
    action: "EXAM_DELETED",
    targetType: "Examination",
    targetId: id,
  });

  return NextResponse.json({ ok: true });
}
