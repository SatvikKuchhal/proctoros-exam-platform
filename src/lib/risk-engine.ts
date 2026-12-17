export interface RiskIndicator {
  eventType: string;
  category: string;
  eventDescription: string;
  timestamp: string;
  severity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  evidence: string;
  confidenceLevel: number; // 0.0 - 1.0
  recommendedAction: string;
  count: number;
}

export interface RiskAssessmentResult {
  overallScore: number;
  riskLevel: "LOW" | "MEDIUM" | "HIGH";
  indicators: RiskIndicator[];
  summary: string;
}

interface RawEvent {
  eventType: string;
  category: string;
  severity: string;
  description: string;
  metadataJson: string | null;
  confidence: number | null;
  timestamp: Date;
}

const EVENT_WEIGHTS: Record<
  string,
  {
    baseWeight: number;
    maxContribution: number;
    severity: RiskIndicator["severity"];
    recommendedAction: string;
    label: string;
  }
> = {
  MULTIPLE_FACES: {
    baseWeight: 18,
    maxContribution: 40,
    severity: "HIGH",
    recommendedAction: "Review webcam snapshots/recordings around the flagged timestamps to verify if another person entered the frame.",
    label: "Multiple Faces Detected",
  },
  FACE_ABSENT: {
    baseWeight: 7,
    maxContribution: 25,
    severity: "MEDIUM",
    recommendedAction: "Check webcam logs for prolonged absence and confirm whether the student adjusted camera angle or stepped away.",
    label: "Prolonged Face Absence",
  },
  HEAD_POSE_AWAY: {
    baseWeight: 4,
    maxContribution: 18,
    severity: "LOW",
    recommendedAction: "Review repeated gaze/head-away intervals alongside question timestamps.",
    label: "Repeated Looking Away from Screen",
  },
  OBJECT_DETECTED: {
    baseWeight: 15,
    maxContribution: 35,
    severity: "HIGH",
    recommendedAction: "Inspect snapshot evidence to confirm whether a phone, book, or unauthorized material was present.",
    label: "Potentially Unauthorized Object Detected",
  },
  SCREEN_SHARE_STOPPED: {
    baseWeight: 14,
    maxContribution: 32,
    severity: "HIGH",
    recommendedAction: "Verify screen-sharing interruption duration and check if network or browser permissions caused the drop.",
    label: "Screen Sharing Interrupted",
  },
  TAB_SWITCH: {
    baseWeight: 6,
    maxContribution: 28,
    severity: "MEDIUM",
    recommendedAction: "Cross-check tab-switch timestamps with answer submission times.",
    label: "Browser Tab Switching",
  },
  WINDOW_BLUR: {
    baseWeight: 5,
    maxContribution: 20,
    severity: "MEDIUM",
    recommendedAction: "Review window focus loss events; could indicate external window usage or OS notifications.",
    label: "Browser Window Focus Lost",
  },
  FULLSCREEN_EXIT: {
    baseWeight: 6,
    maxContribution: 20,
    severity: "MEDIUM",
    recommendedAction: "Check if student exited full-screen intentionally or due to system prompt.",
    label: "Full-Screen Mode Exited",
  },
  PAGE_VISIBILITY: {
    baseWeight: 5,
    maxContribution: 18,
    severity: "LOW",
    recommendedAction: "Review page visibility changes alongside tab-switch and focus-loss events.",
    label: "Page Visibility Hidden",
  },
  AUDIO_SPIKE: {
    baseWeight: 5,
    maxContribution: 18,
    severity: "LOW",
    recommendedAction: "Check audio activity logs for background noise vs. spoken conversation.",
    label: "Unusual Audio Activity",
  },
  MULTI_VOICE: {
    baseWeight: 16,
    maxContribution: 35,
    severity: "HIGH",
    recommendedAction: "Review audio logs (if recording is enabled) to determine if another speaker was present.",
    label: "Multiple Distinct Voices Suspected",
  },
  CAMERA_OBSTRUCTION: {
    baseWeight: 12,
    maxContribution: 28,
    severity: "HIGH",
    recommendedAction: "Verify webcam feed obstruction or low-light condition.",
    label: "Possible Camera Obstruction",
  },
  CAMERA_DISCONNECT: {
    baseWeight: 8,
    maxContribution: 20,
    severity: "MEDIUM",
    recommendedAction: "Check technical logs for hardware/permission disconnection.",
    label: "Webcam Disconnected",
  },
  MIC_DISCONNECT: {
    baseWeight: 6,
    maxContribution: 15,
    severity: "LOW",
    recommendedAction: "Check microphone permission or hardware disconnect logs.",
    label: "Microphone Disconnected",
  },
  NETWORK_DISCONNECT: {
    baseWeight: 4,
    maxContribution: 15,
    severity: "LOW",
    recommendedAction: "Assess whether frequent network drops correlate with suspicious activity.",
    label: "Network Connection Interruption",
  },
  MULTI_MONITOR_DETECTED: {
    baseWeight: 12,
    maxContribution: 18,
    severity: "MEDIUM",
    recommendedAction: "Verify whether an external display was used during the assessment.",
    label: "Multiple Monitors Detected",
  },
  AUTOMATION_DETECTED: {
    baseWeight: 30,
    maxContribution: 45,
    severity: "CRITICAL",
    recommendedAction: "Automated browser (WebDriver) detected. Inspect session environment and logs immediately.",
    label: "Automated Browser / WebDriver Detected",
  },
  VIRTUAL_CAMERA_DETECTED: {
    baseWeight: 22,
    maxContribution: 35,
    severity: "HIGH",
    recommendedAction: "Virtual camera software detected in media device list; review webcam snapshots.",
    label: "Virtual Camera Device Detected",
  },
  CLIPBOARD_ATTEMPT: {
    baseWeight: 6,
    maxContribution: 22,
    severity: "MEDIUM",
    recommendedAction: "Review clipboard copy/paste attempts alongside question response timestamps.",
    label: "Clipboard Copy/Paste Attempt",
  },
  DEVTOOLS_SUSPECTED: {
    baseWeight: 14,
    maxContribution: 28,
    severity: "HIGH",
    recommendedAction: "Inspect viewport vs outer window dimension delta and DevTools shortcut logs.",
    label: "Developer Tools Suspected",
  },
  RESTRICTED_SHORTCUT: {
    baseWeight: 7,
    maxContribution: 22,
    severity: "MEDIUM",
    recommendedAction: "Check keyboard shortcut event log (e.g., F12, PrintScreen, Ctrl+Shift+I).",
    label: "Restricted Keyboard Shortcut Used",
  },
  SYNTHETIC_INPUT_DETECTED: {
    baseWeight: 35,
    maxContribution: 60,
    severity: "CRITICAL",
    recommendedAction: "Untrusted synthetic mouse/keyboard event (isTrusted=false) detected, consistent with automated extension input. Review immediately.",
    label: "Synthetic / Automated Input Detected",
  },
  EXTENSION_DOM_INJECTION: {
    baseWeight: 25,
    maxContribution: 45,
    severity: "HIGH",
    recommendedAction: "Unauthorized DOM node or style injection detected during examination.",
    label: "Browser Extension DOM Injection",
  },
  BULK_TEXT_INJECTION: {
    baseWeight: 18,
    maxContribution: 38,
    severity: "HIGH",
    recommendedAction: "Large text/code block inserted instantaneously without keystrokes; inspect answer history.",
    label: "Bulk Text / Code Injection",
  },
  SIDEPANEL_OR_DEVTOOLS_DETECTED: {
    baseWeight: 15,
    maxContribution: 30,
    severity: "HIGH",
    recommendedAction: "Large viewport-to-window delta detected, indicating a docked browser side panel or DevTools.",
    label: "Browser Side Panel / DevTools Suspected",
  },
  PROLONGED_TAB_AWAY: {
    baseWeight: 14,
    maxContribution: 40,
    severity: "HIGH",
    recommendedAction: "Student remained on another tab/window for 25+ seconds; review periodic shared-screen snapshots.",
    label: "Prolonged Time Away From Exam Tab",
  },
  AUTO_SUBMIT_VIOLATION_LIMIT: {
    baseWeight: 40,
    maxContribution: 60,
    severity: "CRITICAL",
    recommendedAction: "Examination was automatically submitted after reaching the maximum tab/window violation limit (5).",
    label: "Auto-Submitted Due to Tab Violation Limit",
  },
};

export function computeRiskAssessment(events: RawEvent[]): RiskAssessmentResult {
  const grouped = new Map<string, RawEvent[]>();

  for (const ev of events) {
    if (!EVENT_WEIGHTS[ev.eventType]) continue;
    const list = grouped.get(ev.eventType) ?? [];
    list.push(ev);
    grouped.set(ev.eventType, list);
  }

  let totalScore = 0;
  const indicators: RiskIndicator[] = [];

  for (const [eventType, group] of grouped.entries()) {
    const rule = EVENT_WEIGHTS[eventType];
    const count = group.length;
    const avgConf =
      group.reduce((acc, e) => acc + (e.confidence ?? 0.75), 0) / count;

    // Single isolated low-severity events contribute minimally; repeated events escalate
    const contribution = Math.min(
      rule.maxContribution,
      rule.baseWeight * Math.pow(count, 0.75) * avgConf
    );
    totalScore += contribution;

    const latest = group[group.length - 1];
    indicators.push({
      eventType,
      category: latest.category,
      eventDescription: `${rule.label} (${count} occurrence${count > 1 ? "s" : ""})`,
      timestamp: latest.timestamp.toISOString(),
      severity: count >= 3 && rule.severity === "MEDIUM" ? "HIGH" : rule.severity,
      evidence: latest.description,
      confidenceLevel: Math.round(avgConf * 100) / 100,
      recommendedAction: rule.recommendedAction,
      count,
    });
  }

  const overallScore = Math.min(100, Math.round(totalScore));
  const riskLevel: RiskAssessmentResult["riskLevel"] =
    overallScore >= 61 ? "HIGH" : overallScore >= 31 ? "MEDIUM" : "LOW";

  indicators.sort((a, b) => {
    const order = { CRITICAL: 4, HIGH: 3, MEDIUM: 2, LOW: 1 };
    return order[b.severity] - order[a.severity] || b.count - a.count;
  });

  const summary =
    indicators.length === 0
      ? "No suspicious behavioral or technical indicators were detected during this session."
      : `Preliminary AI analysis identified ${indicators.length} indicator category(ies) with an overall risk score of ${overallScore}/100 (${riskLevel}). This score is an automated preliminary signal only and does not constitute proof of academic misconduct; administrator review of the timeline and evidence is required.`;

  return {
    overallScore,
    riskLevel,
    indicators,
    summary,
  };
}
