import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { NextRequest } from "next/server";
import { createHmac } from "node:crypto";
import { getR2JsonObject, putR2JsonObject } from "./r2TransactionArchive";

export const ADMIN_COOKIE_NAME = "findnow_admin_token";
export const ADMIN_CREDENTIALS_KEY = "customer-data/admin-auth/v1/credentials.json.gz";
const SESSION_MS = 8 * 60 * 60 * 1000;
const SCRYPT_COST_BYTES = 64;
export type AdminCredentialDocument = { adminId: string; passwordSalt: string; passwordHash: string; tokenSecret: string; updatedAt: string };
let cachedCredentials: AdminCredentialDocument | null = null;
let cacheExpiresAt = 0;

async function readCredentials(): Promise<AdminCredentialDocument | null> {
  if (cachedCredentials && Date.now() < cacheExpiresAt) return cachedCredentials;
  try {
    const document = await getR2JsonObject<AdminCredentialDocument | null>(ADMIN_CREDENTIALS_KEY, null);
    cachedCredentials = document; cacheExpiresAt = Date.now() + 30_000;
    return document;
  } catch {
    cachedCredentials = null; cacheExpiresAt = Date.now() + 5_000;
    return null;
  }
}

export async function adminCredentialsConfigured(): Promise<boolean> {
  return Boolean(await readCredentials());
}

export async function getConfiguredAdminId(): Promise<string | null> {
  return (await readCredentials())?.adminId || null;
}

export async function verifyAdminCredentials(adminId: string, password: string): Promise<boolean> {
  const credentials = await readCredentials();
  if (!credentials || credentials.adminId !== adminId) return false;
  const calculated = scryptSync(password, Buffer.from(credentials.passwordSalt, "base64url"), SCRYPT_COST_BYTES);
  const expected = Buffer.from(credentials.passwordHash, "hex");
  return calculated.length === expected.length && timingSafeEqual(calculated, expected);
}

function signature(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("hex");
}

function constantTimeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left); const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function createAdminToken(adminId: string): Promise<string> {
  const credentials = await readCredentials();
  if (!credentials || credentials.adminId !== adminId) throw new Error("Cloudflare 관리자 인증 정보가 설정되지 않았습니다.");
  const expiresAt = Date.now() + SESSION_MS;
  const payload = Buffer.from(JSON.stringify({ adminId, expiresAt })).toString("base64url");
  return `${payload}.${signature(payload, credentials.tokenSecret)}`;
}

export async function isAdminRequest(request: NextRequest): Promise<boolean> {
  const credentials = await readCredentials();
  if (!credentials) return false;
  const token = request.cookies.get(ADMIN_COOKIE_NAME)?.value;
  if (!token) return false;
  const [payload, suppliedSignature, extra] = token.split(".");
  if (!payload || !suppliedSignature || extra || !constantTimeEqual(suppliedSignature, signature(payload, credentials.tokenSecret))) return false;
  try {
    const decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { adminId?: string; expiresAt?: number };
    return decoded.adminId === credentials.adminId && typeof decoded.expiresAt === "number" && decoded.expiresAt > Date.now();
  } catch { return false; }
}

export const ADMIN_SESSION_MAX_AGE_SECONDS = SESSION_MS / 1000;

/** Used only by the one-time operator bootstrap script. */
export function buildAdminCredentialDocument(adminId: string, password: string, tokenSecret: string): AdminCredentialDocument {
  const salt = randomBytes(16);
  const passwordSalt = Buffer.from(salt).toString("base64url");
  const passwordHash = scryptSync(password, Buffer.from(passwordSalt, "base64url"), SCRYPT_COST_BYTES).toString("hex");
  return { adminId, passwordSalt, passwordHash, tokenSecret, updatedAt: new Date().toISOString() };
}

export async function saveAdminCredentialDocument(document: AdminCredentialDocument) {
  await putR2JsonObject(ADMIN_CREDENTIALS_KEY, document);
  cachedCredentials = document; cacheExpiresAt = Date.now() + 30_000;
}
