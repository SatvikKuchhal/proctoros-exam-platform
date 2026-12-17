import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/api-guard";
import { prisma } from "@/lib/prisma";
import { recordAuditLog } from "@/lib/auth";

const reviewSchema = z.object({
  status: z.enum(["PENDING", "REVIEWED", "DISMISSED", "ESCALATED"]),
  remarks: z.string().max(2000).optional(),
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ studentExamId: string }> }
) {
  const guard = await requireAdmin(req, "reviews:write");
  if ("error" in guard) return guard.error;

  const { studentExamId } = await params;
  const body = await req.json();
  const parsed = reviewSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid review payload" }, { status: 400 });
  }

  let reviewerId = guard.session.adminId;
  if (!reviewerId) {
    const admin = await prisma.administrator.findFirst({ where: { userId: guard.session.userId } });
    reviewerId = admin?.id;
  }

  const review = await prisma.adminReview.upsert({
    where: { studentExaminationId: studentExamId },
    update: {
      status: parsed.data.status,
      remarks: parsed.data.remarks,
      reviewerId: reviewerId ?? null,
      reviewedAt: new Date(),
    },
    create: {
      studentExaminationId: studentExamId,
      status: parsed.data.status,
      remarks: parsed.data.remarks,
      reviewerId: reviewerId ?? null,
      reviewedAt: new Date(),
    },
  });

  await recordAuditLog({
    actorId: guard.session.userId,
    action: "ADMIN_REVIEW_SUBMITTED",
    targetType: "StudentExamination",
    targetId: studentExamId,
    details: { status: parsed.data.status },
  });

  return NextResponse.json({ review });
}
