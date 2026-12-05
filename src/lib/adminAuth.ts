import { NextRequest } from "next/server";
import { createHmac, timingSafeEqual } from "node:crypto";

export const ADMIN_COOKIE_NAME = "findnow_admin_token";
const SESSION_MS = 8 * 60 * 60 * 1000;

export function adminCredentialsConfigured(): boolean {
  return Boolean(
    process.env.ADMIN_ID?.trim() &&
      process.env.ADMIN_PASSWORD &&
      process.env.ADMIN_JWT_SECRET &&
      process.env.ADMIN_JWT_SECRET.length >= 32
  );
}

function signature(payload: string): string {
  return createHmac("sha256", process.env.ADMIN_JWT_SECRET!).update(payload).digest("hex");
}

function constantTimeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function createAdminToken(adminId: string): string {
  const expiresAt = Date.now() + SESSION_MS;
  const payload = Buffer.from(JSON.stringify({ adminId, expiresAt })).toString("base64url");
  return `${payload}.${signature(payload)}`;
}

export function isAdminRequest(request: NextRequest): boolean {
  if (!adminCredentialsConfigured()) return false;
  const token = request.cookies.get(ADMIN_COOKIE_NAME)?.value;
  if (!token) return false;
  const [payload, suppliedSignature, extra] = token.split(".");
  if (!payload || !suppliedSignature || extra || !constantTimeEqual(suppliedSignature, signature(payload))) return false;
  try {
    const decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      adminId?: string;
      expiresAt?: number;
    };
    return decoded.adminId === process.env.ADMIN_ID && typeof decoded.expiresAt === "number" && decoded.expiresAt > Date.now();
  } catch {
    return false;
  }
}

export const ADMIN_SESSION_MAX_AGE_SECONDS = SESSION_MS / 1000;
