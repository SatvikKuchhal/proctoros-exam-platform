import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  console.log("Seeding ProctorOS database...");

  // 1. Roles
  const rolesData = [
    {
      name: "SUPER_ADMIN",
      description: "Full platform control including security, audit logs, and admin management",
      permissions: JSON.stringify([
        "exams:read", "exams:write", "exams:delete",
        "students:read", "students:write", "students:delete",
        "monitoring:read", "monitoring:write", "forensics:read",
        "recordings:read", "reviews:write", "reports:export",
        "audit:read", "admins:manage",
      ]),
    },
    {
      name: "EXAM_ADMIN",
      description: "Create and manage examinations, students, and reports",
      permissions: JSON.stringify([
        "exams:read", "exams:write", "exams:delete",
        "students:read", "students:write",
        "monitoring:read", "forensics:read", "recordings:read",
        "reviews:write", "reports:export",
      ]),
    },
    {
      name: "PROCTOR",
      description: "Monitor live examinations, inspect forensics, and review flagged incidents",
      permissions: JSON.stringify([
        "exams:read", "students:read",
        "monitoring:read", "monitoring:write", "forensics:read",
        "recordings:read", "reviews:write",
      ]),
    },
    {
      name: "STUDENT",
      description: "Access student portal, pre-exam checks, and assigned examinations",
      permissions: JSON.stringify(["student:portal", "student:exam"]),
    },
  ];

  const roles: Record<string, string> = {};
  for (const r of rolesData) {
    const upserted = await prisma.role.upsert({
      where: { name: r.name },
      update: { description: r.description, permissions: r.permissions },
      create: r,
    });
    roles[r.name] = upserted.id;
  }

  // 2. Batches
  const batchCS = await prisma.batch.upsert({
    where: { code: "CS-2026-A" },
    update: {},
    create: {
      name: "Computer Science 2026 - Section A",
      code: "CS-2026-A",
      description: "Senior undergraduate Computer Science cohort",
    },
  });

  const batchDS = await prisma.batch.upsert({
    where: { code: "DS-2026-B" },
    update: {},
    create: {
      name: "Data Science & AI 2026 - Section B",
      code: "DS-2026-B",
      description: "Graduate Data Science and Machine Learning cohort",
    },
  });

  // 3. Administrators
  const adminPasswordHash = await bcrypt.hash("Admin@123", 10);
  const proctorPasswordHash = await bcrypt.hash("Proctor@123", 10);
  const studentPasswordHash = await bcrypt.hash("Student@123", 10);

  const superAdminUser = await prisma.user.upsert({
    where: { email: "admin@proctoros.edu" },
    update: {},
    create: {
      email: "admin@proctoros.edu",
      name: "Dr. Elena Vance",
      passwordHash: adminPasswordHash,
      roleId: roles["SUPER_ADMIN"],
      administrator: {
        create: {
          adminCode: "ADM-001",
          department: "Academic Integrity & Assessment",
          title: "Chief Examination Controller",
        },
      },
    },
    include: { administrator: true },
  });

  await prisma.user.upsert({
    where: { email: "examadmin@proctoros.edu" },
    update: {},
    create: {
      email: "examadmin@proctoros.edu",
      name: "Marcus Sterling",
      passwordHash: adminPasswordHash,
      roleId: roles["EXAM_ADMIN"],
      administrator: {
        create: {
          adminCode: "ADM-002",
          department: "Computer Science",
          title: "Examination Coordinator",
        },
      },
    },
  });

  await prisma.user.upsert({
    where: { email: "proctor@proctoros.edu" },
    update: {},
    create: {
      email: "proctor@proctoros.edu",
      name: "Priya Nair",
      passwordHash: proctorPasswordHash,
      roleId: roles["PROCTOR"],
      administrator: {
        create: {
          adminCode: "PRC-001",
          department: "Online Proctoring Center",
          title: "Lead Live Proctor",
        },
      },
    },
  });

  // 4. Students
  const studentProfiles = [
    { email: "student@proctoros.edu", name: "Aarav Sharma", code: "STU-2026-001", batchId: batchCS.id, dept: "Computer Science" },
    { email: "maya.lin@proctoros.edu", name: "Maya Lin", code: "STU-2026-002", batchId: batchCS.id, dept: "Computer Science" },
    { email: "liam.oconnor@proctoros.edu", name: "Liam O'Connor", code: "STU-2026-003", batchId: batchCS.id, dept: "Computer Science" },
    { email: "sofia.patel@proctoros.edu", name: "Sofia Patel", code: "STU-2026-004", batchId: batchDS.id, dept: "Data Science" },
    { email: "noah.kim@proctoros.edu", name: "Noah Kim", code: "STU-2026-005", batchId: batchDS.id, dept: "Data Science" },
  ];

  const createdStudents: { id: string; userId: string; name: string }[] = [];
  for (const sp of studentProfiles) {
    const user = await prisma.user.upsert({
      where: { email: sp.email },
      update: {},
      create: {
        email: sp.email,
        name: sp.name,
        passwordHash: studentPasswordHash,
        roleId: roles["STUDENT"],
        student: {
          create: {
            studentCode: sp.code,
            batchId: sp.batchId,
            department: sp.dept,
          },
        },
      },
      include: { student: true },
    });
    if (user.student) {
      createdStudents.push({ id: user.student.id, userId: user.id, name: user.name });
    }
  }

  const adminId = superAdminUser.administrator!.id;
  const now = new Date();
  const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);
  const fourHoursLater = new Date(now.getTime() + 4 * 60 * 60 * 1000);
  const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const tomorrowEnd = new Date(tomorrow.getTime() + 2 * 60 * 60 * 1000);
  const threeDaysAgo = new Date(now.getTime() - 72 * 60 * 60 * 1000);
  const threeDaysAgoEnd = new Date(threeDaysAgo.getTime() + 90 * 60 * 1000);

  // 5. Examinations
  const activeExam = await prisma.examination.upsert({
    where: { code: "CS-401-MIDTERM" },
    update: {},
    create: {
      title: "Distributed Systems & Cloud Architecture",
      code: "CS-401-MIDTERM",
      description: "Midterm assessment covering consensus protocols, replication, CAP theorem, and fault tolerance.",
      instructions:
        "1. Ensure your webcam, microphone, and entire-screen sharing remain active throughout the examination.\n2. Do not switch tabs or exit full-screen mode.\n3. All answers are auto-saved every few seconds.\n4. Calculators and external reference materials are not permitted.",
      durationMinutes: 60,
      startTime: oneHourAgo,
      endTime: fourHoursLater,
      totalMarks: 25,
      passingMarks: 10,
      negativeMarking: true,
      randomizeQuestions: false,
      randomizeOptions: false,
      autoSubmit: true,
      requireWebcam: true,
      requireMicrophone: true,
      requireScreenShare: true,
      requireFullscreen: true,
      recordWebcam: true,
      recordScreen: false,
      recordAudio: false,
      retentionDays: 30,
      status: "ACTIVE",
      createdById: adminId,
      questions: {
        create: [
          {
            type: "MCQ",
            prompt: "According to the CAP theorem, during a network partition (P), a distributed data store must choose between which two guarantees?",
            marks: 4,
            negativeMarks: 1,
            orderIndex: 0,
            options: {
              create: [
                { label: "Consistency and Availability", isCorrect: true, orderIndex: 0 },
                { label: "Atomicity and Durability", isCorrect: false, orderIndex: 1 },
                { label: "Latency and Throughput", isCorrect: false, orderIndex: 2 },
                { label: "Serialization and Isolation", isCorrect: false, orderIndex: 3 },
              ],
            },
          },
          {
            type: "MULTI_SELECT",
            prompt: "Which of the following are core safety properties of the Raft consensus algorithm? (Select all that apply)",
            marks: 5,
            negativeMarks: 1,
            orderIndex: 1,
            options: {
              create: [
                { label: "Election Safety: at most one leader can be elected in a given term", isCorrect: true, orderIndex: 0 },
                { label: "Leader Completeness: if a log entry is committed, it will be present in the logs of future leaders", isCorrect: true, orderIndex: 1 },
                { label: "Byzantine Fault Tolerance against malicious nodes", isCorrect: false, orderIndex: 2 },
                { label: "Log Matching: if two logs contain an entry with the same index and term, they are identical up to that index", isCorrect: true, orderIndex: 3 },
              ],
            },
          },
          {
            type: "NUMERICAL",
            prompt: "In a Raft cluster with 7 nodes, what is the minimum number of nodes required to form a majority quorum?",
            marks: 4,
            negativeMarks: 0,
            orderIndex: 2,
            correctNumerical: 4,
            numericalTolerance: 0.01,
          },
          {
            type: "DESCRIPTIVE",
            prompt: "Explain the difference between Two-Phase Commit (2PC) and Saga patterns for distributed transactions, and describe when you would choose one over the other.",
            marks: 6,
            negativeMarks: 0,
            orderIndex: 3,
          },
          {
            type: "CODE",
            prompt: "Implement a thread-safe / async-safe token bucket rate limiter function `allowRequest(tokens, lastRefillMs, nowMs, ratePerSec, capacity)` in TypeScript that returns `{ allowed: boolean, remaining: number }`.",
            codeLanguage: "typescript",
            codeStarter: `export function allowRequest(\n  tokens: number,\n  lastRefillMs: number,\n  nowMs: number,\n  ratePerSec: number,\n  capacity: number\n): { allowed: boolean; remaining: number } {\n  // Your implementation here\n  return { allowed: false, remaining: tokens };\n}`,
            marks: 6,
            negativeMarks: 0,
            orderIndex: 4,
          },
        ],
      },
    },
  });

  const upcomingExam = await prisma.examination.upsert({
    where: { code: "AI-302-QUIZ" },
    update: {},
    create: {
      title: "Machine Learning Foundations",
      code: "AI-302-QUIZ",
      description: "Assessment on supervised learning, regularization, gradient descent, and evaluation metrics.",
      instructions:
        "1. Webcam and microphone verification are required.\n2. Complete all questions within 45 minutes.",
      durationMinutes: 45,
      startTime: tomorrow,
      endTime: tomorrowEnd,
      totalMarks: 15,
      passingMarks: 6,
      negativeMarking: false,
      randomizeQuestions: true,
      randomizeOptions: true,
      autoSubmit: true,
      requireWebcam: true,
      requireMicrophone: true,
      requireScreenShare: true,
      requireFullscreen: true,
      status: "SCHEDULED",
      createdById: adminId,
      questions: {
        create: [
          {
            type: "MCQ",
            prompt: "Which regularization technique adds an L1 penalty proportional to the absolute value of weights, encouraging sparsity?",
            marks: 5,
            orderIndex: 0,
            options: {
              create: [
                { label: "Lasso Regression", isCorrect: true, orderIndex: 0 },
                { label: "Ridge Regression", isCorrect: false, orderIndex: 1 },
                { label: "Batch Normalization", isCorrect: false, orderIndex: 2 },
                { label: "Dropout", isCorrect: false, orderIndex: 3 },
              ],
            },
          },
          {
            type: "NUMERICAL",
            prompt: "If a binary classifier has Precision = 0.80 and Recall = 0.80, what is its F1-score?",
            marks: 5,
            orderIndex: 1,
            correctNumerical: 0.8,
            numericalTolerance: 0.01,
          },
          {
            type: "DESCRIPTIVE",
            prompt: "Describe the bias-variance tradeoff and how cross-validation helps diagnose underfitting vs. overfitting.",
            marks: 5,
            orderIndex: 2,
          },
        ],
      },
    },
  });

  const completedExam = await prisma.examination.upsert({
    where: { code: "SEC-201-FINAL" },
    update: {},
    create: {
      title: "Web Security & Cryptography",
      code: "SEC-201-FINAL",
      description: "Final examination covering TLS, OWASP Top 10, authentication, and symmetric/asymmetric encryption.",
      instructions: "Standard proctored examination rules apply.",
      durationMinutes: 90,
      startTime: threeDaysAgo,
      endTime: threeDaysAgoEnd,
      totalMarks: 20,
      passingMarks: 10,
      status: "COMPLETED",
      createdById: adminId,
      questions: {
        create: [
          {
            type: "MCQ",
            prompt: "Which HTTP response header mitigates Cross-Site Scripting (XSS) by restricting script execution sources?",
            marks: 10,
            orderIndex: 0,
            options: {
              create: [
                { label: "Content-Security-Policy", isCorrect: true, orderIndex: 0 },
                { label: "X-Powered-By", isCorrect: false, orderIndex: 1 },
                { label: "Accept-Encoding", isCorrect: false, orderIndex: 2 },
                { label: "Cache-Control", isCorrect: false, orderIndex: 3 },
              ],
            },
          },
          {
            type: "MCQ",
            prompt: "Which mode of AES provides authenticated encryption with associated data (AEAD)?",
            marks: 10,
            orderIndex: 1,
            options: {
              create: [
                { label: "AES-GCM", isCorrect: true, orderIndex: 0 },
                { label: "AES-ECB", isCorrect: false, orderIndex: 1 },
                { label: "AES-CBC without MAC", isCorrect: false, orderIndex: 2 },
                { label: "ROT13", isCorrect: false, orderIndex: 3 },
              ],
            },
          },
        ],
      },
    },
  });

  // 6. Assign students to exams
  for (const stu of createdStudents) {
    await prisma.studentExamination.upsert({
      where: { studentId_examinationId: { studentId: stu.id, examinationId: activeExam.id } },
      update: {},
      create: {
        studentId: stu.id,
        examinationId: activeExam.id,
        status: "REGISTERED",
        totalMarks: activeExam.totalMarks,
      },
    });
    await prisma.studentExamination.upsert({
      where: { studentId_examinationId: { studentId: stu.id, examinationId: upcomingExam.id } },
      update: {},
      create: {
        studentId: stu.id,
        examinationId: upcomingExam.id,
        status: "REGISTERED",
        totalMarks: upcomingExam.totalMarks,
      },
    });
  }

  // 7. Seed a completed forensic record for Aarav Sharma on SEC-201-FINAL
  const primaryStudent = createdStudents[0];
  if (primaryStudent) {
    const se = await prisma.studentExamination.upsert({
      where: { studentId_examinationId: { studentId: primaryStudent.id, examinationId: completedExam.id } },
      update: {},
      create: {
        studentId: primaryStudent.id,
        examinationId: completedExam.id,
        status: "EVALUATED",
        startedAt: threeDaysAgo,
        submittedAt: new Date(threeDaysAgo.getTime() + 42 * 60 * 1000),
        score: 20,
        totalMarks: 20,
        percentage: 100,
        timeSpentSeconds: 2520,
      },
    });

    const existingSessions = await prisma.examSession.count({ where: { studentExaminationId: se.id } });
    if (existingSessions === 0) {
      const session = await prisma.examSession.create({
        data: {
          studentExaminationId: se.id,
          status: "COMPLETED",
          startedAt: threeDaysAgo,
          endedAt: new Date(threeDaysAgo.getTime() + 42 * 60 * 1000),
          ipAddress: "192.168.1.42",
          approximateRegion: "Bengaluru, IN (Local Network)",
          userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0",
          consentGiven: true,
          consentTimestamp: threeDaysAgo,
          loginTimestamp: threeDaysAgo,
          logoutTimestamp: new Date(threeDaysAgo.getTime() + 42 * 60 * 1000),
          deviceInfo: {
            create: {
              browserName: "Chrome",
              browserVersion: "131.0",
              browserEngine: "Blink",
              osName: "Windows",
              osVersion: "11",
              deviceType: "Laptop",
              screenResolution: "1920x1080",
              viewportDimensions: "1920x960",
              timezone: "Asia/Kolkata",
              language: "en-US",
              networkType: "wifi",
              networkDownlink: "45 Mbps",
            },
          },
          proctoringEvents: {
            create: [
              {
                eventType: "EXAM_START",
                category: "SYSTEM",
                severity: "INFO",
                description: "Examination session initialized after pre-check and consent.",
                confidence: 1.0,
                timestamp: threeDaysAgo,
              },
              {
                eventType: "WINDOW_BLUR",
                category: "BROWSER",
                severity: "MEDIUM",
                description: "Browser window lost focus for 8 seconds.",
                confidence: 0.95,
                timestamp: new Date(threeDaysAgo.getTime() + 12 * 60 * 1000),
              },
              {
                eventType: "HEAD_POSE_AWAY",
                category: "WEBCAM",
                severity: "LOW",
                description: "Student looked away from screen for 4 seconds.",
                confidence: 0.78,
                timestamp: new Date(threeDaysAgo.getTime() + 21 * 60 * 1000),
              },
              {
                eventType: "EXAM_SUBMIT",
                category: "SYSTEM",
                severity: "INFO",
                description: "Examination submitted by student.",
                confidence: 1.0,
                timestamp: new Date(threeDaysAgo.getTime() + 42 * 60 * 1000),
              },
            ],
          },
        },
      });

      await prisma.riskAssessment.upsert({
        where: { studentExaminationId: se.id },
        update: {},
        create: {
          studentExaminationId: se.id,
          overallScore: 8,
          riskLevel: "LOW",
          indicatorsJson: JSON.stringify([
            {
              eventType: "WINDOW_BLUR",
              category: "BROWSER",
              eventDescription: "Browser Window Focus Lost (1 occurrence)",
              timestamp: new Date(threeDaysAgo.getTime() + 12 * 60 * 1000).toISOString(),
              severity: "LOW",
              evidence: "Browser window lost focus for 8 seconds.",
              confidenceLevel: 0.95,
              recommendedAction: "Review window focus loss events; could indicate external window usage or OS notifications.",
              count: 1,
            },
          ]),
          summary: "Preliminary AI analysis identified 1 minor indicator with an overall risk score of 8/100 (LOW). No misconduct inferred.",
        },
      });

      await prisma.adminReview.upsert({
        where: { studentExaminationId: se.id },
        update: {},
        create: {
          studentExaminationId: se.id,
          reviewerId: adminId,
          status: "REVIEWED",
          remarks: "Clean session. Single brief focus loss likely due to OS notification.",
          reviewedAt: new Date(threeDaysAgo.getTime() + 3 * 60 * 60 * 1000),
        },
      });

      await prisma.notification.create({
        data: {
          recipientId: superAdminUser.id,
          title: "Examination Completed",
          message: `Aarav Sharma submitted Web Security & Cryptography (${session.id.slice(0, 8)}).`,
          severity: "INFO",
          category: "EXAM",
          relatedSessionId: session.id,
        },
      });
    }
  }

  console.log("Seed completed successfully!");
}

main()
  .catch((e) => {
    console.error("Seed error:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
