import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { NextRequest } from "next/server";
import { prisma } from "./prisma";
import {
  AUTH_COOKIE_NAME,
  RoleName,
  SessionPayload,
  signSessionToken,
  verifySessionToken,
} from "./jwt";

export { AUTH_COOKIE_NAME, signSessionToken, verifySessionToken };
export type { RoleName, SessionPayload };

export const ROLE_PERMISSIONS: Record<RoleName, string[]> = {
  SUPER_ADMIN: [
    "exams:read",
    "exams:write",
    "exams:delete",
    "students:read",
    "students:write",
    "students:delete",
    "monitoring:read",
    "monitoring:write",
    "forensics:read",
    "recordings:read",
    "reviews:write",
    "reports:export",
    "audit:read",
    "admins:manage",
  ],
  EXAM_ADMIN: [
    "exams:read",
    "exams:write",
    "exams:delete",
    "students:read",
    "students:write",
    "monitoring:read",
    "forensics:read",
    "recordings:read",
    "reviews:write",
    "reports:export",
  ],
  PROCTOR: [
    "exams:read",
    "students:read",
    "monitoring:read",
    "monitoring:write",
    "forensics:read",
    "recordings:read",
    "reviews:write",
  ],
  STUDENT: ["student:portal", "student:exam"],
};

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export async function getSessionFromCookies(): Promise<SessionPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(AUTH_COOKIE_NAME)?.value;
  if (!token) return null;
  return verifySessionToken(token);
}

export async function getSessionFromRequest(req: NextRequest): Promise<SessionPayload | null> {
  const token =
    req.cookies.get(AUTH_COOKIE_NAME)?.value ||
    req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return null;
  return verifySessionToken(token);
}

export function hasPermission(role: RoleName, permission: string): boolean {
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

export function isAdminRole(role: RoleName): boolean {
  return role === "SUPER_ADMIN" || role === "EXAM_ADMIN" || role === "PROCTOR";
}

export async function recordAuditLog(params: {
  actorId?: string | null;
  action: string;
  targetType: string;
  targetId?: string | null;
  details?: Record<string, unknown>;
  ipAddress?: string | null;
}) {
  try {
    await prisma.auditLog.create({
      data: {
        actorId: params.actorId ?? null,
        action: params.action,
        targetType: params.targetType,
        targetId: params.targetId ?? null,
        detailsJson: params.details ? JSON.stringify(params.details) : null,
        ipAddress: params.ipAddress ?? null,
      },
    });
  } catch (err) {
    console.error("[AuditLog] Failed to write audit log:", err);
  }
}
