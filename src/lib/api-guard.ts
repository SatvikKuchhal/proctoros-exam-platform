import { NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest, hasPermission, isAdminRole, SessionPayload } from "./auth";

export async function requireAuth(
  req: NextRequest,
  permission?: string
): Promise<{ session: SessionPayload } | { error: NextResponse }> {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return { error: NextResponse.json({ error: "Authentication required" }, { status: 401 }) };
  }
  if (permission && !hasPermission(session.role, permission)) {
    return { error: NextResponse.json({ error: "Forbidden: insufficient permissions" }, { status: 403 }) };
  }
  return { session };
}

export async function requireAdmin(
  req: NextRequest,
  permission?: string
): Promise<{ session: SessionPayload } | { error: NextResponse }> {
  const res = await requireAuth(req, permission);
  if ("error" in res) return res;
  if (!isAdminRole(res.session.role)) {
    return { error: NextResponse.json({ error: "Forbidden: administrator access required" }, { status: 403 }) };
  }
  return res;
}
