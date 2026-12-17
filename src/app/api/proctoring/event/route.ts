import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/api-guard";
import { prisma } from "@/lib/prisma";
import { computeRiskAssessment } from "@/lib/risk-engine";

export async function POST(req: NextRequest) {
  const guard = await requireAuth(req, "student:exam");
  if ("error" in guard) return guard.error;

  try {
    const body = await req.json();
    const { examSessionId, eventType, category, severity, description, metadata, confidence } = body;

    if (!examSessionId || !eventType || !description) {
      return NextResponse.json({ error: "Missing required event fields" }, { status: 400 });
    }

    const session = await prisma.examSession.findUnique({
      where: { id: examSessionId },
      include: {
        studentExamination: {
          include: {
            student: { include: { user: { select: { name: true } } } },
            examination: { select: { title: true } },
          },
        },
      },
    });

    if (!session) {
      return NextResponse.json({ error: "Exam session not found" }, { status: 404 });
    }

    const event = await prisma.proctoringEvent.create({
      data: {
        examSessionId,
        eventType,
        category: category || "SYSTEM",
        severity: severity || "MEDIUM",
        description,
        metadataJson: metadata ? JSON.stringify(metadata) : null,
        confidence: confidence ?? 0.85,
        timestamp: new Date(),
      },
    });

    // Update live risk assessment
    const allEvents = await prisma.proctoringEvent.findMany({
      where: { examSessionId },
      orderBy: { timestamp: "asc" },
    });
    const risk = computeRiskAssessment(allEvents);

    await prisma.riskAssessment.upsert({
      where: { studentExaminationId: session.studentExaminationId },
      update: {
        overallScore: risk.overallScore,
        riskLevel: risk.riskLevel,
        indicatorsJson: JSON.stringify(risk.indicators),
        summary: risk.summary,
      },
      create: {
        studentExaminationId: session.studentExaminationId,
        overallScore: risk.overallScore,
        riskLevel: risk.riskLevel,
        indicatorsJson: JSON.stringify(risk.indicators),
        summary: risk.summary,
      },
    });

    // Create notification for HIGH / CRITICAL events
    if (severity === "HIGH" || severity === "CRITICAL") {
      await prisma.notification.create({
        data: {
          title: `Proctoring Alert: ${eventType.replace(/_/g, " ")}`,
          message: `${session.studentExamination.student.user.name} (${session.studentExamination.student.studentCode}) — ${description}`,
          severity: severity === "CRITICAL" ? "CRITICAL" : "WARNING",
          category: "PROCTORING",
          relatedSessionId: examSessionId,
        },
      });
    }

    return NextResponse.json({ event, riskScore: risk.overallScore, riskLevel: risk.riskLevel }, { status: 201 });
  } catch (err) {
    console.error("[Proctoring Event Error]", err);
    return NextResponse.json({ error: "Failed to log proctoring event" }, { status: 500 });
  }
}
