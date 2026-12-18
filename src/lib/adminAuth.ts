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

// ── 로그인 보호·이력 ──────────────────────────────────────────────
// 같은 접속지(IP 해시)에서 15분 안에 5번 틀리면 15분 동안 로그인을 막는다. IP 원문은 저장하지 않는다.
export const ADMIN_SECURITY_KEY = "customer-data/admin-auth/v1/security.json.gz";
const LOCK_WINDOW_MS = 15 * 60 * 1000;
const LOCK_FAILURES = 5;
export type AdminLoginEvent = { at: string; ok: boolean; adminId: string; ip: string; device: string; reason?: string };
type SecurityDocument = { failures: { at: number; ipHash: string }[]; history: AdminLoginEvent[] };

export function requestFingerprint(request: NextRequest) {
  const ip = (request.headers.get("x-forwarded-for") || "").split(",")[0].trim() || request.headers.get("x-real-ip") || "local";
  const ua = request.headers.get("user-agent") || "";
  const masked = ip.includes(".") ? ip.split(".").slice(0, 2).join(".") + ".*.*" : ip.includes(":") ? ip.split(":").slice(0, 2).join(":") + ":…" : ip;
  const device = `${/iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac OS/.test(ua) ? "macOS" : "기타"} · ${/Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : /Firefox\//.test(ua) ? "Firefox" : "브라우저"}`;
  return { ipHash: createHmac("sha256", "findnow-admin-ip").update(ip).digest("hex").slice(0, 24), masked, device };
}

async function readSecurity(): Promise<SecurityDocument> {
  const doc = await getR2JsonObject<SecurityDocument | null>(ADMIN_SECURITY_KEY, null).catch(() => null);
  return { failures: doc?.failures || [], history: doc?.history || [] };
}

/** 잠금 중이면 풀리는 시각(ms)을, 아니면 null을 돌려준다. */
export async function adminLockedUntil(request: NextRequest): Promise<number | null> {
  const { ipHash } = requestFingerprint(request);
  const recent = (await readSecurity()).failures.filter((f) => f.ipHash === ipHash && Date.now() - f.at < LOCK_WINDOW_MS);
  return recent.length >= LOCK_FAILURES ? Math.max(...recent.map((f) => f.at)) + LOCK_WINDOW_MS : null;
}

export async function recordAdminLogin(request: NextRequest, adminId: string, ok: boolean, reason?: string) {
  const { ipHash, masked, device } = requestFingerprint(request);
  const doc = await readSecurity();
  const now = Date.now();
  doc.failures = doc.failures.filter((f) => now - f.at < LOCK_WINDOW_MS && !(ok && f.ipHash === ipHash));
  if (!ok) doc.failures.push({ at: now, ipHash });
  doc.history = [{ at: new Date(now).toISOString(), ok, adminId: adminId.slice(0, 40), ip: masked, device, reason }, ...doc.history].slice(0, 100);
  await putR2JsonObject(ADMIN_SECURITY_KEY, doc).catch(() => undefined);
}

export async function adminLoginHistory() { return (await readSecurity()).history; }

export const ADMIN_ID_RULE = /^[a-zA-Z0-9_.-]{4,32}$/;
/** 10자 이상, 영문·숫자·특수문자 중 두 종류 이상. */
export function adminPasswordProblem(password: string, adminId: string) {
  if (password.length < 10) return "비밀번호는 10자 이상이어야 합니다.";
  const kinds = [/[a-zA-Z]/, /\d/, /[^a-zA-Z0-9]/].filter((r) => r.test(password)).length;
  if (kinds < 2) return "영문·숫자·특수문자 중 두 종류 이상을 섞어 주세요.";
  if (password.toLowerCase().includes(adminId.toLowerCase())) return "비밀번호에 아이디를 넣을 수 없습니다.";
  return null;
}

/** 아이디·비밀번호를 바꾸고 서명 키를 새로 만든다. 다른 곳에 열려 있던 관리자 세션은 모두 끊긴다. */
export async function changeAdminCredentials(newId: string, newPassword: string) {
  const document = buildAdminCredentialDocument(newId, newPassword, randomBytes(48).toString("base64url"));
  await saveAdminCredentialDocument(document);
  return document;
}
