import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/api-guard";
import { prisma } from "@/lib/prisma";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await requireAuth(req, "student:exam");
  if ("error" in guard) return guard.error;

  const { id } = await params;
  const body = await req.json();
  const { consentGiven, deviceInfo } = body;

  if (!consentGiven) {
    return NextResponse.json(
      { error: "Explicit student consent is required before starting a proctored examination." },
      { status: 400 }
    );
  }

  const student = await prisma.student.findUnique({
    where: { userId: guard.session.userId },
    include: { user: { select: { name: true } } },
  });
  if (!student) return NextResponse.json({ error: "Student not found" }, { status: 404 });

  const studentExam = await prisma.studentExamination.findUnique({
    where: { studentId_examinationId: { studentId: student.id, examinationId: id } },
    include: { examination: true },
  });
  if (!studentExam) {
    return NextResponse.json({ error: "Not registered for this exam" }, { status: 404 });
  }
  if (["SUBMITTED", "AUTO_SUBMITTED", "EVALUATED"].includes(studentExam.status)) {
    return NextResponse.json({ error: "Examination already submitted." }, { status: 400 });
  }

  const now = new Date();
  if (!studentExam.startedAt) {
    await prisma.studentExamination.update({
      where: { id: studentExam.id },
      data: {
        status: "IN_PROGRESS",
        startedAt: now,
      },
    });
    await prisma.student.update({
      where: { id: student.id },
      data: { consentAcceptedAt: now },
    });
  }

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "127.0.0.1";
  const userAgent = req.headers.get("user-agent") || "Unknown";

  const examSession = await prisma.examSession.create({
    data: {
      studentExaminationId: studentExam.id,
      status: "ACTIVE",
      startedAt: now,
      ipAddress: ip,
      approximateRegion: ip === "127.0.0.1" || ip === "::1" ? "Local Network" : "IP Geolocation Pending",
      userAgent,
      consentGiven: true,
      consentTimestamp: now,
      loginTimestamp: now,
      deviceInfo: deviceInfo
        ? {
            create: {
              browserName: deviceInfo.browserName,
              browserVersion: deviceInfo.browserVersion,
              browserEngine: deviceInfo.browserEngine,
              osName: deviceInfo.osName,
              osVersion: deviceInfo.osVersion,
              deviceType: deviceInfo.deviceType,
              screenResolution: deviceInfo.screenResolution,
              viewportDimensions: deviceInfo.viewportDimensions,
              outerDimensions: deviceInfo.outerDimensions ?? null,
              pixelRatio: deviceInfo.pixelRatio ?? null,
              isMultiMonitor: deviceInfo.isMultiMonitor ?? null,
              timezone: deviceInfo.timezone,
              language: deviceInfo.language,
              networkType: deviceInfo.networkType,
              networkDownlink: deviceInfo.networkDownlink,
              networkRttMs: deviceInfo.networkRttMs ?? null,
              cpuCores: deviceInfo.cpuCores ?? null,
              deviceMemoryGb: deviceInfo.deviceMemoryGb ?? null,
              gpuRenderer: deviceInfo.gpuRenderer ?? null,
              cameraLabel: deviceInfo.cameraLabel ?? null,
              micLabel: deviceInfo.micLabel ?? null,
              isWebdriver: deviceInfo.isWebdriver ?? null,
              extendedJson: deviceInfo.extendedJson ?? null,
            },
          }
        : undefined,
      proctoringEvents: {
        create: [
          {
            eventType: "EXAM_START",
            category: "SYSTEM",
            severity: "INFO",
            description: "Examination session started after system pre-check and student consent.",
            confidence: 1.0,
            timestamp: now,
          },
          ...(deviceInfo?.isMultiMonitor
            ? [
                {
                  eventType: "MULTI_MONITOR_DETECTED",
                  category: "SYSTEM",
                  severity: "MEDIUM",
                  description: "Extended / multiple monitor configuration detected via Screen API.",
                  confidence: 0.95,
                  timestamp: now,
                },
              ]
            : []),
          ...(deviceInfo?.isWebdriver
            ? [
                {
                  eventType: "AUTOMATION_DETECTED",
                  category: "BROWSER",
                  severity: "HIGH",
                  description: "Automated browser (navigator.webdriver=true) detected at session start.",
                  confidence: 0.99,
                  timestamp: now,
                },
              ]
            : []),
          ...(deviceInfo?.cameraLabel && /obs|virtual|manycam|snap/i.test(deviceInfo.cameraLabel)
            ? [
                {
                  eventType: "VIRTUAL_CAMERA_DETECTED",
                  category: "WEBCAM",
                  severity: "HIGH",
                  description: `Virtual camera device detected: ${deviceInfo.cameraLabel}`,
                  confidence: 0.9,
                  timestamp: now,
                },
              ]
            : []),
        ],
      },
    },
  });

  await prisma.notification.create({
    data: {
      title: "Student Joined Examination",
      message: `${student.user.name} (${student.studentCode}) started ${studentExam.examination.title}.`,
      severity: "INFO",
      category: "EXAM",
      relatedSessionId: examSession.id,
    },
  });

  const io = (globalThis as unknown as { io?: { to: (r: string) => { emit: (e: string, p: unknown) => void } } }).io;
  if (io) {
    io.to("admins").emit("monitoring:notification", {
      title: "Student Joined Examination",
      message: `${student.user.name} started ${studentExam.examination.title}.`,
      severity: "INFO",
      timestamp: now.toISOString(),
    });
  }

  return NextResponse.json({
    sessionId: examSession.id,
    studentExaminationId: studentExam.id,
    startedAt: studentExam.startedAt ?? now,
  });
}
