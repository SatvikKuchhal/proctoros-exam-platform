import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/api-guard";
import { prisma } from "@/lib/prisma";
import { redis } from "@/lib/redis";

export async function GET(req: NextRequest) {
  const guard = await requireAdmin(req, "exams:read");
  if ("error" in guard) return guard.error;

  const [
    totalStudents,
    totalExams,
    activeExams,
    completedExams,
    upcomingExams,
    inProgressExams,
    suspiciousCount,
    techIssuesCount,
    recentNotifications,
    riskDistributionRaw,
    examsList,
  ] = await Promise.all([
    prisma.student.count(),
    prisma.examination.count(),
    prisma.examination.count({ where: { status: "ACTIVE" } }),
    prisma.examination.count({ where: { status: "COMPLETED" } }),
    prisma.examination.count({ where: { status: "SCHEDULED" } }),
    prisma.studentExamination.count({ where: { status: "IN_PROGRESS" } }),
    prisma.riskAssessment.count({ where: { riskLevel: { in: ["MEDIUM", "HIGH"] } } }),
    prisma.proctoringEvent.count({
      where: {
        eventType: {
          in: ["CAMERA_DISCONNECT", "MIC_DISCONNECT", "NETWORK_DISCONNECT", "SCREEN_SHARE_STOPPED"],
        },
      },
    }),
    prisma.notification.findMany({
      orderBy: { createdAt: "desc" },
      take: 10,
    }),
    prisma.riskAssessment.groupBy({
      by: ["riskLevel"],
      _count: { _all: true },
    }),
    prisma.examination.findMany({
      include: {
        _count: { select: { questions: true, studentExams: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 6,
    }),
  ]);

  // Also count Redis live sessions
  const liveKeys = await redis.keys("live:session:*");
  const currentlyTaking = Math.max(inProgressExams, liveKeys.length);

  const riskChart = [
    { name: "Low Risk", value: riskDistributionRaw.find((r) => r.riskLevel === "LOW")?._count._all ?? 0, color: "#10b981" },
    { name: "Medium Risk", value: riskDistributionRaw.find((r) => r.riskLevel === "MEDIUM")?._count._all ?? 0, color: "#f59e0b" },
    { name: "High Risk", value: riskDistributionRaw.find((r) => r.riskLevel === "HIGH")?._count._all ?? 0, color: "#ef4444" },
  ];

  // Event category breakdown for chart
  const eventCategoriesRaw = await prisma.proctoringEvent.groupBy({
    by: ["category"],
    _count: { _all: true },
  });

  const activityChart = eventCategoriesRaw.map((c) => ({
    category: c.category,
    events: c._count._all,
  }));

  return NextResponse.json({
    stats: {
      totalStudents,
      totalExams,
      activeExams,
      completedExams,
      upcomingExams,
      currentlyTaking,
      suspiciousStudents: suspiciousCount,
      technicalIssues: techIssuesCount,
    },
    riskChart,
    activityChart,
    recentNotifications,
    recentExams: examsList,
  });
}
