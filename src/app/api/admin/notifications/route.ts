import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/api-guard";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  const guard = await requireAdmin(req, "monitoring:read");
  if ("error" in guard) return guard.error;

  const notifications = await prisma.notification.findMany({
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  const unreadCount = await prisma.notification.count({ where: { isRead: false } });

  return NextResponse.json({ notifications, unreadCount });
}

export async function PATCH(req: NextRequest) {
  const guard = await requireAdmin(req, "monitoring:read");
  if ("error" in guard) return guard.error;

  const { id, markAll } = await req.json();
  if (markAll) {
    await prisma.notification.updateMany({ where: { isRead: false }, data: { isRead: true } });
  } else if (id) {
    await prisma.notification.update({ where: { id }, data: { isRead: true } });
  }

  return NextResponse.json({ ok: true });
}
