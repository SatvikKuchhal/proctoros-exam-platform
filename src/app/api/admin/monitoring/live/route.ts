import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/api-guard";
import { prisma } from "@/lib/prisma";
import { redis } from "@/lib/redis";

export async function GET(req: NextRequest) {
  const guard = await requireAdmin(req, "monitoring:read");
  if ("error" in guard) return guard.error;

  // Fetch active sessions from DB
  const activeDbSessions = await prisma.examSession.findMany({
    where: { status: { in: ["ACTIVE", "INTERRUPTED"] } },
    include: {
      studentExamination: {
        include: {
          student: {
            include: {
              user: { select: { name: true, email: true, avatarUrl: true } },
              batch: true,
            },
          },
          examination: {
            select: {
              id: true,
              title: true,
              code: true,
              durationMinutes: true,
              _count: { select: { questions: true } },
            },
          },
          answers: { select: { id: true } },
          riskAssessment: true,
        },
      },
      proctoringEvents: {
        orderBy: { timestamp: "desc" },
        take: 1,
      },
    },
    orderBy: { startedAt: "desc" },
  });

  const liveCards = await Promise.all(
    activeDbSessions.map(async (s) => {
      const redisRaw = await redis.get(`live:session:${s.id}`);
      const liveTelemetry = redisRaw ? JSON.parse(redisRaw) : null;
      const se = s.studentExamination;
      const latestEv = s.proctoringEvents[0];
      const riskScore = liveTelemetry?.riskScore ?? se.riskAssessment?.overallScore ?? 0;

      const statusColor: "GREEN" | "YELLOW" | "RED" =
        liveTelemetry?.connectionStatus === "DISCONNECTED" || riskScore >= 61
          ? "RED"
          : riskScore >= 31 || liveTelemetry?.screenShareActive === false || liveTelemetry?.webcamActive === false
          ? "YELLOW"
          : "GREEN";

      return {
        sessionId: s.id,
        studentExaminationId: se.id,
        studentName: se.student.user.name,
        studentCode: se.student.studentCode,
        studentEmail: se.student.user.email,
        batchName: se.student.batch?.name || "Unassigned",
        examTitle: se.examination.title,
        examCode: se.examination.code,
        durationSeconds:
          liveTelemetry?.durationSeconds ??
          Math.floor((Date.now() - new Date(s.startedAt).getTime()) / 1000),
        answeredCount: liveTelemetry?.answeredCount ?? se.answers.length,
        totalQuestions: se.examination._count.questions,
        webcamActive: liveTelemetry?.webcamActive ?? true,
        micActive: liveTelemetry?.micActive ?? true,
        screenShareActive: liveTelemetry?.screenShareActive ?? true,
        connectionStatus: liveTelemetry?.connectionStatus ?? "ONLINE",
        riskScore,
        latestEvent: liveTelemetry?.latestEvent ?? latestEv?.description ?? "Monitoring active",
        snapshotDataUrl: liveTelemetry?.snapshotDataUrl ?? null,
        screenSnapshotDataUrl: liveTelemetry?.screenSnapshotDataUrl ?? null,
        tabViolationCount: liveTelemetry?.tabViolationCount ?? 0,
        statusColor,
        startedAt: s.startedAt,
      };
    })
  );

  return NextResponse.json({ sessions: liveCards });
}
