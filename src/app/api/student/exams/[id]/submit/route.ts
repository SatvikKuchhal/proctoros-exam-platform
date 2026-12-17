import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/api-guard";
import { prisma } from "@/lib/prisma";
import { computeRiskAssessment } from "@/lib/risk-engine";
import { redis } from "@/lib/redis";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await requireAuth(req, "student:exam");
  if ("error" in guard) return guard.error;

  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const isAutoSubmit = Boolean(body.autoSubmitted);

  const student = await prisma.student.findUnique({
    where: { userId: guard.session.userId },
    include: { user: { select: { name: true } } },
  });
  if (!student) return NextResponse.json({ error: "Student not found" }, { status: 404 });

  const studentExam = await prisma.studentExamination.findUnique({
    where: { studentId_examinationId: { studentId: student.id, examinationId: id } },
    include: {
      examination: {
        include: {
          questions: { include: { options: true } },
        },
      },
      answers: true,
      sessions: {
        include: { proctoringEvents: true },
      },
    },
  });

  if (!studentExam) return NextResponse.json({ error: "Examination record not found" }, { status: 404 });
  if (["SUBMITTED", "AUTO_SUBMITTED", "EVALUATED"].includes(studentExam.status)) {
    return NextResponse.json({ studentExam });
  }

  // Auto-grade objective questions
  let totalScore = 0;
  const totalMarks = studentExam.examination.totalMarks || 100;

  for (const question of studentExam.examination.questions) {
    const ans = studentExam.answers.find((a) => a.questionId === question.id);
    if (!ans) continue;

    let isCorrect: boolean | null = null;
    let marksAwarded = 0;

    if (question.type === "MCQ") {
      const selected: string[] = ans.selectedOptionIds ? JSON.parse(ans.selectedOptionIds) : [];
      const correctOpt = question.options.find((o) => o.isCorrect);
      if (selected.length > 0 && correctOpt) {
        isCorrect = selected[0] === correctOpt.id;
        marksAwarded = isCorrect
          ? question.marks
          : studentExam.examination.negativeMarking
          ? -question.negativeMarks
          : 0;
      }
    } else if (question.type === "MULTI_SELECT") {
      const selected: string[] = ans.selectedOptionIds ? JSON.parse(ans.selectedOptionIds) : [];
      const correctIds = question.options.filter((o) => o.isCorrect).map((o) => o.id).sort();
      const sortedSelected = [...selected].sort();
      if (selected.length > 0) {
        isCorrect =
          correctIds.length === sortedSelected.length &&
          correctIds.every((val, idx) => val === sortedSelected[idx]);
        marksAwarded = isCorrect
          ? question.marks
          : studentExam.examination.negativeMarking
          ? -question.negativeMarks
          : 0;
      }
    } else if (question.type === "NUMERICAL" && question.correctNumerical !== null) {
      if (ans.numericalAnswer !== null) {
        const tol = question.numericalTolerance ?? 0.01;
        isCorrect = Math.abs(ans.numericalAnswer - question.correctNumerical) <= tol;
        marksAwarded = isCorrect ? question.marks : 0;
      }
    }

    totalScore += marksAwarded;
    await prisma.answer.update({
      where: { id: ans.id },
      data: { isCorrect, marksAwarded },
    });
  }

  totalScore = Math.max(0, Math.round(totalScore * 100) / 100);
  const percentage = Math.round((totalScore / totalMarks) * 10000) / 100;
  const now = new Date();
  const timeSpentSeconds = studentExam.startedAt
    ? Math.floor((now.getTime() - new Date(studentExam.startedAt).getTime()) / 1000)
    : 0;

  const updated = await prisma.studentExamination.update({
    where: { id: studentExam.id },
    data: {
      status: isAutoSubmit ? "AUTO_SUBMITTED" : "SUBMITTED",
      submittedAt: now,
      score: totalScore,
      totalMarks,
      percentage,
      timeSpentSeconds,
    },
  });

  // Close active sessions & log EXAM_SUBMIT
  for (const s of studentExam.sessions) {
    if (s.status !== "COMPLETED") {
      await prisma.examSession.update({
        where: { id: s.id },
        data: { status: "COMPLETED", endedAt: now, logoutTimestamp: now },
      });
      await prisma.proctoringEvent.create({
        data: {
          examSessionId: s.id,
          eventType: "EXAM_SUBMIT",
          category: "SYSTEM",
          severity: "INFO",
          description: isAutoSubmit
            ? "Examination auto-submitted upon timer expiration."
            : "Examination submitted by student.",
          confidence: 1.0,
          timestamp: now,
        },
      });
      await redis.del(`live:session:${s.id}`);
    }
  }

  // Compute AI Risk Assessment
  const allEvents = await prisma.proctoringEvent.findMany({
    where: { examSession: { studentExaminationId: studentExam.id } },
    orderBy: { timestamp: "asc" },
  });
  const risk = computeRiskAssessment(allEvents);

  await prisma.riskAssessment.upsert({
    where: { studentExaminationId: studentExam.id },
    update: {
      overallScore: risk.overallScore,
      riskLevel: risk.riskLevel,
      indicatorsJson: JSON.stringify(risk.indicators),
      summary: risk.summary,
    },
    create: {
      studentExaminationId: studentExam.id,
      overallScore: risk.overallScore,
      riskLevel: risk.riskLevel,
      indicatorsJson: JSON.stringify(risk.indicators),
      summary: risk.summary,
    },
  });

  await prisma.adminReview.upsert({
    where: { studentExaminationId: studentExam.id },
    update: {},
    create: {
      studentExaminationId: studentExam.id,
      status: "PENDING",
    },
  });

  await prisma.notification.create({
    data: {
      title: isAutoSubmit ? "Examination Auto-Submitted" : "Examination Submitted",
      message: `${student.user.name} completed ${studentExam.examination.title} (Risk: ${risk.riskLevel} - ${risk.overallScore}/100).`,
      severity: risk.riskLevel === "HIGH" ? "CRITICAL" : "INFO",
      category: "EXAM",
      relatedSessionId: studentExam.sessions[0]?.id,
    },
  });

  return NextResponse.json({
    studentExam: updated,
    riskAssessment: risk,
  });
}
