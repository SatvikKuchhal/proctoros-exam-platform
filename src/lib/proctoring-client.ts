"use client";

export interface CollectedDeviceInfo {
  browserName: string;
  browserVersion: string;
  browserEngine: string;
  osName: string;
  osVersion: string;
  deviceType: "Desktop" | "Laptop" | "Tablet";
  screenResolution: string;
  viewportDimensions: string;
  outerDimensions: string;
  pixelRatio: number;
  isMultiMonitor: boolean;
  timezone: string;
  language: string;
  networkType: string;
  networkDownlink: string;
  networkRttMs: number | null;
  cpuCores: number | null;
  deviceMemoryGb: number | null;
  gpuRenderer: string | null;
  cameraLabel: string | null;
  micLabel: string | null;
  isWebdriver: boolean;
  extendedJson: string;
}

function getGpuRenderer(): string | null {
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl") || canvas.getContext("experimental-webgl");
    if (!gl) return null;
    const webgl = gl as WebGLRenderingContext;
    const ext = webgl.getExtension("WEBGL_debug_renderer_info");
    if (ext) {
      return webgl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || null;
    }
    return webgl.getParameter(webgl.RENDERER) || null;
  } catch {
    return null;
  }
}

export async function collectExtendedSystemInfo(): Promise<CollectedDeviceInfo> {
  const base = collectDeviceInformation();
  let cameraLabel: string | null = null;
  let micLabel: string | null = null;
  let videoInputs = 0;
  let audioInputs = 0;

  try {
    if (navigator.mediaDevices?.enumerateDevices) {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const cams = devices.filter((d) => d.kind === "videoinput");
      const mics = devices.filter((d) => d.kind === "audioinput");
      videoInputs = cams.length;
      audioInputs = mics.length;
      cameraLabel = cams.map((c) => c.label || "Camera").join(", ") || null;
      micLabel = mics.map((m) => m.label || "Microphone").join(", ") || null;
    }
  } catch {
    // ignore
  }

  const extended = {
    availScreen: `${window.screen.availWidth}x${window.screen.availHeight}`,
    colorDepth: window.screen.colorDepth,
    orientation: window.screen.orientation?.type || "unknown",
    languages: navigator.languages ? [...navigator.languages] : [navigator.language],
    platform: navigator.platform || "unknown",
    maxTouchPoints: navigator.maxTouchPoints ?? 0,
    cookieEnabled: navigator.cookieEnabled,
    videoInputCount: videoInputs,
    audioInputCount: audioInputs,
    windowOffset: `${window.screenX},${window.screenY}`,
  };

  return {
    ...base,
    cameraLabel,
    micLabel,
    extendedJson: JSON.stringify(extended),
  };
}

export function collectDeviceInformation(): CollectedDeviceInfo {
  const ua = navigator.userAgent;
  let browserName = "Unknown";
  let browserVersion = "Unknown";
  let browserEngine = "Unknown";

  if (ua.includes("Edg/")) {
    browserName = "Microsoft Edge";
    browserVersion = ua.split("Edg/")[1]?.split(" ")[0] || "";
    browserEngine = "Blink";
  } else if (ua.includes("Chrome/")) {
    browserName = "Chrome";
    browserVersion = ua.split("Chrome/")[1]?.split(" ")[0] || "";
    browserEngine = "Blink";
  } else if (ua.includes("Firefox/")) {
    browserName = "Firefox";
    browserVersion = ua.split("Firefox/")[1]?.split(" ")[0] || "";
    browserEngine = "Gecko";
  } else if (ua.includes("Safari/") && !ua.includes("Chrome")) {
    browserName = "Safari";
    browserVersion = ua.split("Version/")[1]?.split(" ")[0] || "";
    browserEngine = "WebKit";
  }

  let osName = "Unknown";
  let osVersion = "";
  if (ua.includes("Windows NT 10.0")) {
    osName = "Windows";
    osVersion = "10/11";
  } else if (ua.includes("Mac OS X")) {
    osName = "macOS";
    osVersion = ua.match(/Mac OS X ([\d_]+)/)?.[1]?.replace(/_/g, ".") || "";
  } else if (ua.includes("Linux")) {
    osName = "Linux";
  }

  const isTablet = /iPad|Tablet|Android(?!.*Mobile)/i.test(ua);
  const deviceType: "Desktop" | "Laptop" | "Tablet" = isTablet
    ? "Tablet"
    : window.screen.width >= 1920
    ? "Desktop"
    : "Laptop";

  const nav = navigator as Navigator & {
    connection?: { effectiveType?: string; downlink?: number; rtt?: number };
    deviceMemory?: number;
  };
  const scr = window.screen as Screen & { isExtended?: boolean };

  return {
    browserName,
    browserVersion,
    browserEngine,
    osName,
    osVersion,
    deviceType,
    screenResolution: `${window.screen.width}x${window.screen.height}`,
    viewportDimensions: `${window.innerWidth}x${window.innerHeight}`,
    outerDimensions: `${window.outerWidth}x${window.outerHeight}`,
    pixelRatio: window.devicePixelRatio || 1,
    isMultiMonitor: Boolean(scr.isExtended),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
    language: navigator.language || "en-US",
    networkType: nav.connection?.effectiveType || "unknown",
    networkDownlink: nav.connection?.downlink ? `${nav.connection.downlink} Mbps` : "unknown",
    networkRttMs: nav.connection?.rtt ?? null,
    cpuCores: navigator.hardwareConcurrency ?? null,
    deviceMemoryGb: nav.deviceMemory ?? null,
    gpuRenderer: getGpuRenderer(),
    cameraLabel: null,
    micLabel: null,
    isWebdriver: Boolean(navigator.webdriver),
    extendedJson: "{}",
  };
}

export interface VisionAnalysisResult {
  faceCount: number;
  headAway: boolean;
  cameraObstructed: boolean;
  detectedObjects: string[];
  confidence: number;
}

export class VisionProctorEngine {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private faceDetector: any = null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private objectDetector: any = null;
  private initialized = false;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null;

  constructor() {
    this.canvas = document.createElement("canvas");
    this.canvas.width = 320;
    this.canvas.height = 240;
    this.ctx = this.canvas.getContext("2d", { willReadFrequently: true });
  }

  async init() {
    if (this.initialized) return;
    this.initialized = true;
    try {
      const vision = await import("@mediapipe/tasks-vision");
      const fileset = await vision.FilesetResolver.forVisionTasks(
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm"
      );
      this.faceDetector = await vision.FaceDetector.createFromOptions(fileset, {
        baseOptions: {
          modelAssetPath:
            "https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite",
          delegate: "GPU",
        },
        runningMode: "VIDEO",
        minDetectionConfidence: 0.5,
      });

      this.objectDetector = await vision.ObjectDetector.createFromOptions(fileset, {
        baseOptions: {
          modelAssetPath:
            "https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite",
          delegate: "GPU",
        },
        runningMode: "VIDEO",
        scoreThreshold: 0.45,
        categoryAllowlist: ["cell phone", "book", "laptop"],
      });
    } catch {
      // Fallback to luminance/obstruction analysis if WASM/CDN is unavailable offline
      this.faceDetector = null;
      this.objectDetector = null;
    }
  }

  captureSnapshot(video: HTMLVideoElement): string | null {
    if (!this.ctx || video.readyState < 2) return null;
    this.ctx.drawImage(video, 0, 0, this.canvas.width, this.canvas.height);
    return this.canvas.toDataURL("image/jpeg", 0.55);
  }

  analyzeFrame(video: HTMLVideoElement): VisionAnalysisResult {
    if (!this.ctx || video.readyState < 2) {
      return { faceCount: 1, headAway: false, cameraObstructed: false, detectedObjects: [], confidence: 0.5 };
    }

    this.ctx.drawImage(video, 0, 0, this.canvas.width, this.canvas.height);
    const frame = this.ctx.getImageData(0, 0, this.canvas.width, this.canvas.height).data;

    // Check camera obstruction via average luminance
    let lumSum = 0;
    const step = 16;
    let samples = 0;
    for (let i = 0; i < frame.length; i += 4 * step) {
      lumSum += 0.299 * frame[i] + 0.587 * frame[i + 1] + 0.114 * frame[i + 2];
      samples++;
    }
    const avgLum = samples > 0 ? lumSum / samples : 128;
    const cameraObstructed = avgLum < 12;

    let faceCount = 1;
    let headAway = false;
    let confidence = 0.7;
    const detectedObjects: string[] = [];

    if (this.faceDetector) {
      try {
        const nowMs = performance.now();
        const result = this.faceDetector.detectForVideo(video, nowMs);
        const detections = result?.detections || [];
        faceCount = detections.length;

        if (faceCount === 1) {
          const det = detections[0];
          confidence = det.categories?.[0]?.score ?? 0.85;
          // Estimate horizontal head turn from nose tip vs eye keypoints
          const kps = det.keypoints;
          if (kps && kps.length >= 3) {
            const rightEyeX = kps[0].x;
            const leftEyeX = kps[1].x;
            const noseX = kps[2].x;
            const eyeMid = (rightEyeX + leftEyeX) / 2;
            const eyeDist = Math.max(0.01, Math.abs(leftEyeX - rightEyeX));
            const offsetRatio = Math.abs(noseX - eyeMid) / eyeDist;
            if (offsetRatio > 0.45) {
              headAway = true;
            }
          }
        }
      } catch {
        // ignore transient frame error
      }
    }

    if (this.objectDetector) {
      try {
        const nowMs = performance.now();
        const objRes = this.objectDetector.detectForVideo(video, nowMs);
        for (const d of objRes?.detections || []) {
          const label = d.categories?.[0]?.categoryName;
          if (label && !detectedObjects.includes(label)) {
            detectedObjects.push(label);
          }
        }
      } catch {
        // ignore
      }
    }

    return {
      faceCount: cameraObstructed ? 0 : faceCount,
      headAway,
      cameraObstructed,
      detectedObjects,
      confidence,
    };
  }
}
