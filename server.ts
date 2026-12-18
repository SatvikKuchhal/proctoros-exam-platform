import express from "express";
import { createServer } from "http";
import next from "next";
import { Server as SocketIOServer } from "socket.io";
import rateLimit from "express-rate-limit";
import { redis } from "./src/lib/redis";
import { verifySessionToken, AUTH_COOKIE_NAME } from "./src/lib/jwt";
import * as cookie from "cookie";

const dev = process.env.NODE_ENV !== "production";
const hostname = "localhost";
const port = parseInt(process.env.PORT || "3000", 10);

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

async function bootstrap() {
  await app.prepare();

  const expressApp = express();
  const httpServer = createServer(expressApp);

  // Basic rate limiting on API routes
  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Too many requests, please slow down." },
  });

  expressApp.use("/api/", apiLimiter);

  // Security headers (preserving Next.js inline scripts & MediaPipe WASM/camera)
  expressApp.use((_req, res, nextFn) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "SAMEORIGIN");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("X-XSS-Protection", "1; mode=block");
    nextFn();
  });

  const io = new SocketIOServer(httpServer, {
    path: "/socket.io",
    cors: {
      origin: true,
      credentials: true,
    },
    maxHttpBufferSize: 2 * 1024 * 1024, // 2MB for snapshots
  });

  // Expose io globally so API routes can emit notifications if needed
  (globalThis as unknown as { io: SocketIOServer }).io = io;

  io.use(async (socket, nextFn) => {
    try {
      const rawCookie = socket.handshake.headers.cookie || "";
      const parsed = cookie.parse(rawCookie);
      const token = parsed[AUTH_COOKIE_NAME] || (socket.handshake.auth?.token as string | undefined);
      if (token) {
        const user = await verifySessionToken(token);
        if (user) {
          socket.data.user = user;
        }
      }
      nextFn();
    } catch {
      nextFn();
    }
  });

  io.on("connection", (socket) => {
    const user = socket.data.user;

    socket.on("admin:join", () => {
      if (user && ["SUPER_ADMIN", "EXAM_ADMIN", "PROCTOR"].includes(user.role)) {
        socket.join("admins");
        socket.emit("admin:joined", { ok: true });
      }
    });

    socket.on("student:join-session", async (payload: {
      sessionId: string;
      studentExaminationId: string;
      studentName: string;
      studentCode: string;
      examTitle: string;
      totalQuestions: number;
    }) => {
      if (!payload?.sessionId) return;
      socket.join(`session:${payload.sessionId}`);
      socket.data.activeSessionId = payload.sessionId;
      socket.data.studentName = payload.studentName;

      const state = {
        ...payload,
        webcamActive: true,
        micActive: true,
        screenShareActive: true,
        connectionStatus: "ONLINE",
        answeredCount: 0,
        riskScore: 0,
        latestEvent: "Session started",
        durationSeconds: 0,
        updatedAt: new Date().toISOString(),
      };

      await redis.set(`live:session:${payload.sessionId}`, JSON.stringify(state), "EX", 120);
      io.to("admins").emit("monitoring:session-joined", state);
    });

    socket.on("student:heartbeat", async (payload: {
      sessionId: string;
      studentExaminationId: string;
      studentName: string;
      studentCode: string;
      examTitle: string;
      webcamActive: boolean;
      micActive: boolean;
      screenShareActive: boolean;
      connectionStatus: string;
      answeredCount: number;
      totalQuestions: number;
      riskScore: number;
      latestEvent?: string;
      durationSeconds: number;
      snapshotDataUrl?: string;
    }) => {
      if (!payload?.sessionId) return;
      const state = {
        ...payload,
        updatedAt: new Date().toISOString(),
      };
      await redis.set(`live:session:${payload.sessionId}`, JSON.stringify(state), "EX", 90);
      io.to("admins").emit("monitoring:telemetry", state);
    });

    socket.on("proctoring:event", (payload: {
      sessionId: string;
      studentName: string;
      studentCode: string;
      examTitle: string;
      eventType: string;
      severity: string;
      description: string;
      riskScore?: number;
      timestamp: string;
    }) => {
      io.to("admins").emit("monitoring:alert", payload);
    });

    socket.on("student:session-ended", async (payload: { sessionId: string; studentName: string }) => {
      if (!payload?.sessionId) return;
      await redis.del(`live:session:${payload.sessionId}`);
      socket.data.activeSessionId = undefined;
      io.to("admins").emit("monitoring:session-ended", payload);
    });

    // WebRTC signaling relay for optional live P2P stream
    socket.on("webrtc:request", (data: { sessionId: string }) => {
      io.to(`session:${data.sessionId}`).emit("webrtc:request", data);
    });

    socket.on("webrtc:offer", (data: { sessionId: string; offer: unknown }) => {
      io.to("admins").emit("webrtc:offer", data);
    });

    socket.on("webrtc:answer", (data: { sessionId: string; answer: unknown }) => {
      io.to(`session:${data.sessionId}`).emit("webrtc:answer", data);
    });

    socket.on("webrtc:ice", (data: { sessionId: string; candidate: unknown; target: "admin" | "student" }) => {
      if (data.target === "admin") {
        io.to("admins").emit("webrtc:ice", data);
      } else {
        io.to(`session:${data.sessionId}`).emit("webrtc:ice", data);
      }
    });

    socket.on("disconnect", async () => {
      const sid = socket.data.activeSessionId;
      if (sid) {
        const raw = await redis.get(`live:session:${sid}`);
        if (raw) {
          const parsed = JSON.parse(raw);
          parsed.connectionStatus = "DISCONNECTED";
          parsed.latestEvent = "Browser socket disconnected";
          parsed.updatedAt = new Date().toISOString();
          await redis.set(`live:session:${sid}`, JSON.stringify(parsed), "EX", 60);
          io.to("admins").emit("monitoring:telemetry", parsed);
          io.to("admins").emit("monitoring:alert", {
            sessionId: sid,
            studentName: socket.data.studentName || parsed.studentName,
            studentCode: parsed.studentCode,
            examTitle: parsed.examTitle,
            eventType: "NETWORK_DISCONNECT",
            severity: "HIGH",
            description: "Student browser disconnected from monitoring socket.",
            timestamp: new Date().toISOString(),
          });
        }
      }
    });
  });

  expressApp.all("/{*path}", (req, res) => {
    return handle(req, res);
  });

  httpServer.listen(port, () => {
    console.log(`> ProctorOS Full-Stack Server ready on http://${hostname}:${port}`);
  });
}

bootstrap().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
