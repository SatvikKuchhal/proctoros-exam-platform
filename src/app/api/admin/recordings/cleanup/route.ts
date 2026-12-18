import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/api-guard";
import { prisma } from "@/lib/prisma";
import { getCfEnv } from "@/lib/cloudflare";
import { recordAuditLog } from "@/lib/auth";

export async function POST(req: NextRequest) {
  const guard = await requireAdmin(req, "recordings:read");
  if ("error" in guard) return guard.error;

  const now = new Date();
  const expired = await prisma.recording.findMany({
    where: { expiresAt: { lt: now } },
  });

  let deletedFiles = 0;
  const cf = await getCfEnv();

  for (const rec of expired) {
    try {
      if (rec.filePath.startsWith("r2://") && cf?.RECORDINGS_BUCKET) {
        const key = rec.filePath.replace(/^r2:\/\//, "");
        const bucket = cf.RECORDINGS_BUCKET as unknown as { delete?: (k: string) => Promise<void> };
        if (bucket.delete) await bucket.delete(key);
        deletedFiles++;
      } else if (!rec.filePath.startsWith("r2://")) {
        const fs = await import("fs/promises");
        const path = await import("path");
        await fs.unlink(path.join(process.cwd(), rec.filePath)).catch(() => {});
        deletedFiles++;
      }
    } catch {
      // ignore missing file
    }
  }

  const deletedRows = await prisma.recording.deleteMany({
    where: { expiresAt: { lt: now } },
  });

  await recordAuditLog({
    actorId: guard.session.userId,
    action: "EXPIRED_RECORDINGS_CLEANED",
    targetType: "Recording",
    details: { deletedRows: deletedRows.count, deletedFiles },
  });

  return NextResponse.json({
    deletedCount: deletedRows.count,
    deletedFiles,
  });
}
