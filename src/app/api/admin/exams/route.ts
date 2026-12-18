import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/api-guard";
import { prisma } from "@/lib/prisma";
import { recordAuditLog } from "@/lib/auth";

const createExamSchema = z.object({
  title: z.string().min(3),
  code: z.string().min(2),
  description: z.string().optional(),
  instructions: z.string().default("Follow all examination integrity rules."),
  durationMinutes: z.number().int().min(1).max(600),
  startTime: z.string(),
  endTime: z.string(),
  totalMarks: z.number().min(1).default(100),
  passingMarks: z.number().min(0).default(40),
  negativeMarking: z.boolean().default(false),
  randomizeQuestions: z.boolean().default(false),
  randomizeOptions: z.boolean().default(false),
  autoSubmit: z.boolean().default(true),
  requireWebcam: z.boolean().default(true),
  requireMicrophone: z.boolean().default(true),
  requireScreenShare: z.boolean().default(true),
  requireFullscreen: z.boolean().default(true),
  recordWebcam: z.boolean().default(false),
  recordScreen: z.boolean().default(false),
  recordAudio: z.boolean().default(false),
  retentionDays: z.number().int().min(1).max(365).default(30),
  maxTabViolations: z.number().int().min(1).max(50).default(5),
  awaySnapshotSeconds: z.number().int().min(10).max(300).default(25),
  publishResults: z.boolean().default(true),
  status: z.enum(["DRAFT", "SCHEDULED", "ACTIVE", "COMPLETED", "ARCHIVED"]).default("SCHEDULED"),
  assignTarget: z.string().optional(), // "ALL", "NONE", or a batchId
});

export async function GET(req: NextRequest) {
  const guard = await requireAdmin(req, "exams:read");
  if ("error" in guard) return guard.error;

  const exams = await prisma.examination.findMany({
    include: {
      _count: {
        select: { questions: true, studentExams: true },
      },
      createdBy: {
        include: { user: { select: { name: true, email: true } } },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ exams });
}

export async function POST(req: NextRequest) {
  const guard = await requireAdmin(req, "exams:write");
  if ("error" in guard) return guard.error;

  try {
    const body = await req.json();
    const parsed = createExamSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid examination data", details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    let adminId = guard.session.adminId;
    if (!adminId) {
      const admin = await prisma.administrator.findFirst();
      if (!admin) return NextResponse.json({ error: "No administrator profile found" }, { status: 400 });
      adminId = admin.id;
    }

    const data = parsed.data;
    const exam = await prisma.examination.create({
      data: {
        title: data.title,
        code: data.code.toUpperCase().trim(),
        description: data.description,
        instructions: data.instructions,
        durationMinutes: data.durationMinutes,
        startTime: new Date(data.startTime),
        endTime: new Date(data.endTime),
        totalMarks: data.totalMarks,
        passingMarks: data.passingMarks,
        negativeMarking: data.negativeMarking,
        randomizeQuestions: data.randomizeQuestions,
        randomizeOptions: data.randomizeOptions,
        autoSubmit: data.autoSubmit,
        requireWebcam: data.requireWebcam,
        requireMicrophone: data.requireMicrophone,
        requireScreenShare: data.requireScreenShare,
        requireFullscreen: data.requireFullscreen,
        recordWebcam: data.recordWebcam,
        recordScreen: data.recordScreen,
        recordAudio: data.recordAudio,
        retentionDays: data.retentionDays,
        maxTabViolations: data.maxTabViolations,
        awaySnapshotSeconds: data.awaySnapshotSeconds,
        publishResults: data.publishResults,
        status: data.status,
        createdById: adminId,
      },
    });

    await recordAuditLog({
      actorId: guard.session.userId,
      action: "EXAM_CREATED",
      targetType: "Examination",
      targetId: exam.id,
      details: { code: exam.code, title: exam.title },
    });

    // Auto-assign students if requested
    if (data.assignTarget && data.assignTarget !== "NONE") {
      const targetStudents =
        data.assignTarget === "ALL"
          ? await prisma.student.findMany({ select: { id: true } })
          : await prisma.student.findMany({
              where: { batchId: data.assignTarget },
              select: { id: true },
            });

      if (targetStudents.length > 0) {
        await prisma.studentExamination.createMany({
          data: targetStudents.map((s) => ({
            studentId: s.id,
            examinationId: exam.id,
            status: "REGISTERED",
            totalMarks: exam.totalMarks,
          })),
        });
      }
    }

    return NextResponse.json({ exam }, { status: 201 });
  } catch (err) {
    console.error("[Create Exam Error]", err);
    return NextResponse.json({ error: "Failed to create examination (code may already exist)." }, { status: 500 });
  }
}
