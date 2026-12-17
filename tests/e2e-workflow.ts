/**
 * End-to-End Integration Test for ProctorOS
 * Covers: Student Registration -> Dashboard -> Exam Start -> Proctoring Events ->
 *         Answer Saving -> Submission -> Admin Login -> Forensics -> Admin Review -> RBAC
 */

const BASE = "http://localhost:3000";

function assert(cond: unknown, msg: string) {
  if (!cond) {
    throw new Error(`ASSERTION FAILED: ${msg}`);
  }
}

async function run() {
  const uniqueEmail = `e2e.student.${Date.now()}@proctoros.edu`;
  console.log("1. Registering new student:", uniqueEmail);

  const regRes = await fetch(`${BASE}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "E2E Test Student",
      email: uniqueEmail,
      password: "Password@123",
      department: "Computer Science",
    }),
  });
  assert(regRes.status === 201, `Expected 201 on register, got ${regRes.status}`);
  const studentCookie = regRes.headers.get("set-cookie")?.split(";")[0] || "";
  assert(studentCookie.includes("proctoros_session"), "Student session cookie missing");

  // RBAC check: Student must NOT access admin overview
  const rbacRes = await fetch(`${BASE}/api/admin/overview`, {
    headers: { Cookie: studentCookie },
  });
  assert(rbacRes.status === 403, `Expected 403 for student accessing admin API, got ${rbacRes.status}`);
  console.log("   RBAC verified (Student blocked from Admin API -> 403)");

  // 2. Student Dashboard
  const dashRes = await fetch(`${BASE}/api/student/dashboard`, {
    headers: { Cookie: studentCookie },
  });
  assert(dashRes.ok, "Student dashboard failed");
  const dashData = await dashRes.json();
  const activeExam = dashData.student.studentExams.find(
    (se: { examination: { status: string } }) => se.examination.status === "ACTIVE"
  );
  assert(activeExam, "No active exam assigned to new student");
  const examId = activeExam.examination.id;
  console.log("2. Student Dashboard loaded. Active Exam:", activeExam.examination.code);

  // 3. Fetch Exam & Verify no answer leakage
  const examRes = await fetch(`${BASE}/api/student/exams/${examId}`, {
    headers: { Cookie: studentCookie },
  });
  assert(examRes.ok, "Failed to fetch student exam");
  const examData = await examRes.json();
  const questions = examData.studentExam.examination.questions;
  assert(questions.length >= 3, "Expected >= 3 questions");
  assert(questions[0].options[0].isCorrect === undefined, "SECURITY: isCorrect leaked to student!");
  console.log("3. Exam questions loaded securely (isCorrect omitted).");

  // 4. Start Exam with consent & device info
  const startRes = await fetch(`${BASE}/api/student/exams/${examId}/start`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: studentCookie },
    body: JSON.stringify({
      consentGiven: true,
      deviceInfo: {
        browserName: "Chrome",
        browserVersion: "131.0",
        osName: "Windows",
        deviceType: "Laptop",
        screenResolution: "1920x1080",
        viewportDimensions: "1920x960",
        timezone: "UTC",
        language: "en-US",
      },
    }),
  });
  assert(startRes.ok, `Exam start failed: ${startRes.status}`);
  const { sessionId, studentExaminationId } = await startRes.json();
  assert(sessionId && studentExaminationId, "Missing sessionId or studentExaminationId");
  console.log("4. Exam started. Session:", sessionId);

  // 5. Log Proctoring Events
  for (const ev of [
    { eventType: "TAB_SWITCH", category: "BROWSER", severity: "MEDIUM", description: "Tab switched during test" },
    { eventType: "MULTIPLE_FACES", category: "WEBCAM", severity: "HIGH", description: "2 faces detected" },
    { eventType: "SCREEN_SHARE_STOPPED", category: "SCREEN", severity: "HIGH", description: "Screen share stopped" },
  ]) {
    const evRes = await fetch(`${BASE}/api/proctoring/event`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: studentCookie },
      body: JSON.stringify({ examSessionId: sessionId, ...ev }),
    });
    assert(evRes.ok, `Proctoring event ${ev.eventType} failed`);
  }
  console.log("5. Proctoring events logged.");

  // 6. Save Answers
  const mcqQ = questions.find((q: { type: string }) => q.type === "MCQ");
  if (mcqQ) {
    const ansRes = await fetch(`${BASE}/api/student/exams/${examId}/answer`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: studentCookie },
      body: JSON.stringify({
        questionId: mcqQ.id,
        selectedOptionIds: [mcqQ.options[0].id],
        isMarkedForReview: false,
      }),
    });
    assert(ansRes.ok, "Failed to save MCQ answer");
  }
  const numQ = questions.find((q: { type: string }) => q.type === "NUMERICAL");
  if (numQ) {
    const ansRes = await fetch(`${BASE}/api/student/exams/${examId}/answer`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: studentCookie },
      body: JSON.stringify({ questionId: numQ.id, numericalAnswer: 4 }),
    });
    assert(ansRes.ok, "Failed to save Numerical answer");
  }
  console.log("6. Answers auto-saved.");

  // 7. Submit Exam
  const subRes = await fetch(`${BASE}/api/student/exams/${examId}/submit`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: studentCookie },
    body: JSON.stringify({ autoSubmitted: false }),
  });
  assert(subRes.ok, `Exam submit failed: ${subRes.status}`);
  const subData = await subRes.json();
  assert(subData.riskAssessment.overallScore > 0, "Expected non-zero risk score after flagged events");
  console.log(
    `7. Exam submitted! Score: ${subData.studentExam.score}/${subData.studentExam.totalMarks}, Risk: ${subData.riskAssessment.overallScore} (${subData.riskAssessment.riskLevel})`
  );

  // 8. Admin Login & Forensics Review
  const adminLoginRes = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "admin@proctoros.edu", password: "Admin@123" }),
  });
  assert(adminLoginRes.ok, "Admin login failed");
  const adminCookie = adminLoginRes.headers.get("set-cookie")?.split(";")[0] || "";

  const forenRes = await fetch(`${BASE}/api/admin/forensics/${studentExaminationId}`, {
    headers: { Cookie: adminCookie },
  });
  assert(forenRes.ok, "Admin forensics fetch failed");
  const forenData = await forenRes.json();
  assert(forenData.forensics.timeline.length >= 5, "Expected >= 5 timeline events");

  const revRes = await fetch(`${BASE}/api/admin/forensics/${studentExaminationId}/review`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: adminCookie },
    body: JSON.stringify({ status: "REVIEWED", remarks: "Verified via E2E integration test." }),
  });
  assert(revRes.ok, "Admin review save failed");
  console.log("8. Admin Forensics & Review verified.");

  const repRes = await fetch(`${BASE}/api/admin/reports`, {
    headers: { Cookie: adminCookie },
  });
  assert(repRes.ok, "Admin reports fetch failed");
  const repData = await repRes.json();
  assert(repData.reports.length > 0, "Expected reports rows");
  console.log(`9. Admin Reports verified (${repData.reports.length} rows).`);

  console.log("\nALL E2E WORKFLOW TESTS PASSED SUCCESSFULLY!");
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
