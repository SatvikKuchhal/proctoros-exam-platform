import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/api-guard";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  const guard = await requireAdmin(req, "students:read");
  if ("error" in guard) return guard.error;

  const batches = await prisma.batch.findMany({
    include: { _count: { select: { students: true } } },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ batches });
}

export async function POST(req: NextRequest) {
  const guard = await requireAdmin(req, "students:write");
  if ("error" in guard) return guard.error;

  const { name, code, description } = await req.json();
  if (!name || !code) {
    return NextResponse.json({ error: "Name and code are required" }, { status: 400 });
  }

  const batch = await prisma.batch.create({
    data: { name, code: code.toUpperCase().trim(), description },
  });

  return NextResponse.json({ batch }, { status: 201 });
}
