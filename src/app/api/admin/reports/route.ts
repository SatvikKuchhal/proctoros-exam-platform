import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/api-guard";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  const guard = await requireAdmin(req, "reports:export");
  if ("error" in guard) return guard.error;

  const records = await prisma.studentExamination.findMany({
    include: {
      student: {
        include: {
          user: { select: { name: true, email: true } },
          batch: true,
        },
      },
      examination: { select: { id: true, title: true, code: true, totalMarks: true, passingMarks: true } },
      riskAssessment: true,
      adminReview: true,
      sessions: {
        include: {
          proctoringEvents: { select: { eventType: true, category: true, severity: true } },
        },
      },
    },
    orderBy: { assignedAt: "desc" },
  });

  const rows = records.map((r) => {
    const events = r.sessions.flatMap((s) => s.proctoringEvents);
    const techIssues = events.filter((e) =>
      ["CAMERA_DISCONNECT", "MIC_DISCONNECT", "NETWORK_DISCONNECT", "SCREEN_SHARE_STOPPED"].includes(e.eventType)
    ).length;
    const suspiciousEvents = events.filter((e) => e.severity !== "INFO").length;

    return {
      id: r.id,
      studentName: r.student.user.name,
      studentCode: r.student.studentCode,
      email: r.student.user.email,
      batch: r.student.batch?.code || "N/A",
      examCode: r.examination.code,
      examTitle: r.examination.title,
      status: r.status,
      score: r.score ?? 0,
      totalMarks: r.totalMarks ?? r.examination.totalMarks,
      percentage: r.percentage ?? 0,
      durationMinutes: Math.round((r.timeSpentSeconds || 0) / 60),
      suspiciousEvents,
      technicalIssues: techIssues,
      riskScore: r.riskAssessment?.overallScore ?? 0,
      riskLevel: r.riskAssessment?.riskLevel ?? "LOW",
      reviewStatus: r.adminReview?.status ?? "PENDING",
      submittedAt: r.submittedAt,
    };
  });

  return NextResponse.json({ reports: rows });
}
