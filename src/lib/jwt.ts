import { SignJWT, jwtVerify } from "jose";

export type RoleName = "SUPER_ADMIN" | "EXAM_ADMIN" | "PROCTOR" | "STUDENT";

export interface SessionPayload {
  userId: string;
  email: string;
  name: string;
  role: RoleName;
  studentId?: string;
  adminId?: string;
}

export const AUTH_COOKIE_NAME = "proctoros_session";

function getJwtSecret(): Uint8Array {
  const secret = process.env.JWT_SECRET || "proctoros-super-secret-dev-key-change-in-production-32chars";
  return new TextEncoder().encode(secret);
}

export async function signSessionToken(payload: SessionPayload): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("8h")
    .sign(getJwtSecret());
}

export async function verifySessionToken(token: string): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecret());
    return payload as unknown as SessionPayload;
  } catch {
    return null;
  }
}
