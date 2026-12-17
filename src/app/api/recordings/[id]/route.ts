import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/api-guard";
import { prisma } from "@/lib/prisma";
import { getCfEnv } from "@/lib/cloudflare";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await requireAdmin(req, "recordings:read");
  if ("error" in guard) return guard.error;

  const { id } = await params;
  const recording = await prisma.recording.findUnique({ where: { id } });
  if (!recording) {
    return NextResponse.json({ error: "Recording not found" }, { status: 404 });
  }

  try {
    if (recording.filePath.startsWith("r2://")) {
      const cf = await getCfEnv();
      const key = recording.filePath.replace(/^r2:\/\//, "");
      const obj = await cf?.RECORDINGS_BUCKET?.get(key);
      if (!obj) {
        return NextResponse.json({ error: "Recording not found in R2" }, { status: 404 });
      }
      const buf = await obj.arrayBuffer();
      return new NextResponse(buf, {
        headers: {
          "Content-Type": recording.mimeType,
          "Cache-Control": "private, max-age=3600",
        },
      });
    }

    const fs = await import("fs/promises");
    const path = await import("path");
    const absPath = path.join(process.cwd(), recording.filePath);
    const data = await fs.readFile(absPath);
    return new NextResponse(data, {
      headers: {
        "Content-Type": recording.mimeType,
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch {
    return NextResponse.json({ error: "Recording file unavailable" }, { status: 404 });
  }
}
