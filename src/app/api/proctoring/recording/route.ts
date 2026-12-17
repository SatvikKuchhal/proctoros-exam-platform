import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/api-guard";
import { prisma } from "@/lib/prisma";
import { getCfEnv } from "@/lib/cloudflare";

export async function POST(req: NextRequest) {
  const guard = await requireAuth(req, "student:exam");
  if ("error" in guard) return guard.error;

  try {
    const body = await req.json();
    const { examSessionId, type, dataUrl, mimeType, durationSeconds } = body;

    if (!examSessionId || !dataUrl || !type) {
      return NextResponse.json({ error: "Missing recording data" }, { status: 400 });
    }

    const session = await prisma.examSession.findUnique({
      where: { id: examSessionId },
      include: {
        studentExamination: {
          include: { examination: { select: { retentionDays: true } } },
        },
      },
    });

    if (!session) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }

    const base64Part = dataUrl.split(",")[1];
    if (!base64Part) {
      return NextResponse.json({ error: "Invalid base64 dataUrl" }, { status: 400 });
    }

    const binaryStr = atob(base64Part);
    const bytes = new Uint8Array(binaryStr.length);
    for (let i = 0; i < binaryStr.length; i++) {
      bytes[i] = binaryStr.charCodeAt(i);
    }

    const ext = mimeType?.includes("webm") ? "webm" : mimeType?.includes("png") ? "png" : "jpg";
    const key = `recordings/${examSessionId}/${type.toLowerCase()}-${Date.now()}.${ext}`;
    const resolvedMime = mimeType || "image/jpeg";

    const cf = await getCfEnv();
    let storedPath = key;

    if (cf?.RECORDINGS_BUCKET) {
      await cf.RECORDINGS_BUCKET.put(key, bytes, {
        httpMetadata: { contentType: resolvedMime },
      });
      storedPath = `r2://${key}`;
    } else {
      const fs = await import("fs/promises");
      const path = await import("path");
      const fullPath = path.join(process.cwd(), "uploads", key);
      await fs.mkdir(path.dirname(fullPath), { recursive: true });
      await fs.writeFile(fullPath, bytes);
      storedPath = path.relative(process.cwd(), fullPath);
    }

    const retentionDays = session.studentExamination.examination.retentionDays || 30;
    const expiresAt = new Date(Date.now() + retentionDays * 24 * 60 * 60 * 1000);

    const recording = await prisma.recording.create({
      data: {
        examSessionId,
        type,
        filePath: storedPath,
        mimeType: resolvedMime,
        durationSeconds: durationSeconds ?? null,
        sizeBytes: bytes.byteLength,
        expiresAt,
      },
    });

    return NextResponse.json({ recording }, { status: 201 });
  } catch (err) {
    console.error("[Proctoring Recording Error]", err);
    return NextResponse.json({ error: "Failed to save recording" }, { status: 500 });
  }
}
