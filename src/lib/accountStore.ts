// 로그인 계정 (서버 전용). 카카오·네이버 간편가입과 이메일 가입을 같은 원장에 저장한다.
// 유료 권한은 여기서 주지 않는다: 권한은 memberStore(결제 원장)가 계산한다.
import { createHash, randomBytes, randomUUID, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import type { NextRequest, NextResponse } from "next/server";
import { deleteR2Object, getR2JsonObject, isR2TransactionArchiveConfigured, listR2TransactionObjectKeys, putR2JsonObject } from "@/lib/r2TransactionArchive";
import { createSignedToken, readSignedToken } from "@/lib/memberStore";
import type { UserProfile } from "@/types/auth";

const scrypt = promisify(scryptCb) as (password: string, salt: Buffer, keylen: number) => Promise<Buffer>;

export const ACCOUNT_ROOT = "customer-data/accounts/v1";
export const SESSION_COOKIE = "findnow_session";
export const SESSION_DAYS = 30;
export const OAUTH_COOKIE = "findnow_oauth";

export type AuthProvider = "kakao" | "naver" | "email";

import { acquisition } from "./acquisition";
export type AccountRecord = {
  acquisition?: string;
  id: string;
  provider: AuthProvider;
  provider_id: string;
  email: string;
  name: string;
  avatar: string | null;
  phone: string | null;
  password_hash: string | null;
  created_at: string;
  updated_at: string;
  last_login_at: string;
  login_count: number;
  disabled: boolean;
  /** 회원 탈퇴 시각. 탈퇴하면 개인정보를 지우고 이 표시만 남긴다. */
  withdrawn_at?: string | null;
  withdraw_reason?: string | null;
};

export const accountStoreConfigured = () => isR2TransactionArchiveConfigured();

const recordKey = (id: string) => `${ACCOUNT_ROOT}/records/${id}.json.gz`;
const lookupKey = (provider: AuthProvider, providerId: string) =>
  `${ACCOUNT_ROOT}/by-login/${createHash("sha256").update(`${provider}:${providerId}`).digest("hex")}.json.gz`;

export async function getAccount(id: string) {
  if (!/^acc_[0-9a-f-]{36}$/.test(id)) return null;
  return getR2JsonObject<AccountRecord | null>(recordKey(id), null);
}

async function saveAccount(record: AccountRecord) {
  record.updated_at = new Date().toISOString();
  await putR2JsonObject(recordKey(record.id), record);
}

export async function findAccount(provider: AuthProvider, providerId: string) {
  const link = await getR2JsonObject<{ id: string } | null>(lookupKey(provider, providerId), null);
  return link ? getAccount(link.id) : null;
}

export async function listAccounts() {
  const keys = await listR2TransactionObjectKeys(`${ACCOUNT_ROOT}/records/`);
  const rows = await Promise.all(keys.map((key) => getR2JsonObject<AccountRecord | null>(key, null)));
  return rows.filter((row): row is AccountRecord => Boolean(row));
}

/** 간편가입: 처음이면 만들고, 있으면 이름·사진을 새로 받아 로그인 기록을 남긴다. */
export async function upsertSocialAccount(input: { acquisition?: string; provider: "kakao" | "naver"; providerId: string; email: string; name: string; avatar: string | null; phone: string | null }) {
  const now = new Date().toISOString();
  const existing = await findAccount(input.provider, input.providerId);
  if (existing) {
    existing.email = input.email || existing.email;
    existing.name = input.name || existing.name;
    existing.avatar = input.avatar || existing.avatar;
    existing.phone = input.phone || existing.phone;
    existing.last_login_at = now;
    existing.login_count += 1;
    await saveAccount(existing);
    return { account: existing, created: false };
  }
  const account: AccountRecord = {
    id: `acc_${randomUUID()}`, provider: input.provider, provider_id: input.providerId, email: input.email, name: input.name,
    avatar: input.avatar, phone: input.phone, password_hash: null, acquisition: acquisition(input.acquisition), created_at: now, updated_at: now, last_login_at: now, login_count: 1, disabled: false,
  };
  await saveAccount(account);
  await putR2JsonObject(lookupKey(input.provider, input.providerId), { id: account.id });
  return { account, created: true };
}

async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, 32);
  return `scrypt$${salt.toString("base64url")}$${hash.toString("base64url")}`;
}

async function checkPassword(stored: string | null, password: string) {
  const [scheme, salt, hash] = (stored || "").split("$");
  if (scheme !== "scrypt" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "base64url");
  const actual = await scrypt(password, Buffer.from(salt, "base64url"), expected.length);
  return timingSafeEqual(expected, actual);
}

export const normalizeEmail = (email: string) => email.trim().toLowerCase();
export const validEmail = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && email.length <= 120;

export async function createEmailAccount(input: { acquisition?: string; email: string; password: string; name: string; phone: string | null }) {
  const email = normalizeEmail(input.email);
  if (await findAccount("email", email)) return { error: "이미 가입된 이메일입니다. 로그인해 주세요." as const };
  const now = new Date().toISOString();
  const account: AccountRecord = {
    id: `acc_${randomUUID()}`, provider: "email", provider_id: email, email, name: input.name, avatar: null, phone: input.phone,
    password_hash: await hashPassword(input.password), acquisition: acquisition(input.acquisition), created_at: now, updated_at: now, last_login_at: now, login_count: 1, disabled: false,
  };
  await saveAccount(account);
  await putR2JsonObject(lookupKey("email", email), { id: account.id });
  return { account };
}

export async function loginEmailAccount(emailInput: string, password: string) {
  const account = await findAccount("email", normalizeEmail(emailInput));
  // 계정이 없을 때도 같은 시간이 걸리게 해서 가입 여부를 알 수 없게 한다.
  const ok = await checkPassword(account?.password_hash ?? "scrypt$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", password);
  if (!account || !ok) return null;
  account.last_login_at = new Date().toISOString();
  account.login_count += 1;
  await saveAccount(account);
  return account;
}

/** 이메일 계정 탈퇴 전 본인 확인용. 로그인 기록은 남기지 않는다. */
export async function verifyAccountPassword(account: AccountRecord, password: string) {
  return checkPassword(account.password_hash, password);
}

/**
 * 회원 탈퇴: 로그인 연결을 지워 같은 이메일·간편 로그인으로 새로 가입할 수 있게 하고,
 * 계정 기록에서는 이름·이메일·전화번호·사진·비밀번호를 지운 뒤 탈퇴 표시만 남긴다.
 */
export async function withdrawAccount(account: AccountRecord, reason: string | null) {
  await deleteR2Object(lookupKey(account.provider, account.provider_id));
  const now = new Date().toISOString();
  const tombstone: AccountRecord = {
    id: account.id, provider: account.provider, provider_id: "", email: "", name: "탈퇴한 회원", avatar: null, phone: null,
    password_hash: null, created_at: account.created_at, updated_at: now, last_login_at: account.last_login_at,
    login_count: account.login_count, disabled: true, withdrawn_at: now, withdraw_reason: reason,
  };
  await saveAccount(tombstone);
  return tombstone;
}

export function toProfile(account: AccountRecord, role: UserProfile["role"] = "general"): UserProfile {
  return {
    id: account.id, email: account.email, name: account.name, role, provider: account.provider,
    avatar: account.avatar || undefined, phone: account.phone || undefined, createdAt: account.created_at.slice(0, 10),
  };
}

const secureCookie = () => process.env.NODE_ENV === "production";

export async function setSessionCookie(response: NextResponse, accountId: string) {
  response.cookies.set({
    name: SESSION_COOKIE, value: await createSignedToken(accountId, SESSION_DAYS, "account"),
    httpOnly: true, secure: secureCookie(), sameSite: "lax", path: "/", maxAge: SESSION_DAYS * 86400,
  });
}

export function clearSessionCookie(response: NextResponse) {
  response.cookies.set({ name: SESSION_COOKIE, value: "", httpOnly: true, secure: secureCookie(), sameSite: "lax", path: "/", maxAge: 0 });
}

export async function accountFromRequest(request: NextRequest) {
  const id = await readSignedToken(request.cookies.get(SESSION_COOKIE)?.value, "account").catch(() => null);
  if (!id) return null;
  const account = await getAccount(id).catch(() => null);
  return account && !account.disabled ? account : null;
}

/** 로그인 뒤 돌아갈 주소: 우리 사이트 안의 경로만 허용한다. */
export function safeReturnTo(value: string | null | undefined) {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return "/";
  return value.slice(0, 300);
}

/** 운영 주소에서는 등록한 콜백 주소와 똑같아야 하므로 AUTH_BASE_URL이 있으면 그것을 쓴다. */
export function authBaseUrl(request: NextRequest) {
  return (process.env.AUTH_BASE_URL || request.nextUrl.origin).replace(/\/$/, "");
}

const env = (name: string) => (process.env[name] || "").trim().replace(/^["']|["']$/g, "");

export function socialConfig(provider: "kakao" | "naver") {
  if (provider === "kakao") {
    // 카카오 개발자 콘솔에서 '카카오 로그인'을 켠 뒤에만 연다(꺼져 있으면 카카오가 KOE004 오류 화면을 보여 준다).
    // KAKAO_LOGIN_CLIENT_ID를 넣거나, 기존 REST 키를 쓰려면 KAKAO_LOGIN_ENABLED=1 만 넣으면 된다.
    // 붙여 넣을 때 섞인 공백·줄바꿈 때문에 invalid_client가 나지 않게 앞뒤를 다듬는다.
    const enabled = env("KAKAO_LOGIN_ENABLED") === "1";
    const clientId = env("KAKAO_LOGIN_CLIENT_ID") || (enabled ? env("KAKAO_REST_API_KEY") : "");
    return { clientId, clientSecret: env("KAKAO_LOGIN_CLIENT_SECRET"), ready: Boolean(clientId) };
  }
  const clientId = env("NAVER_LOGIN_CLIENT_ID");
  const clientSecret = env("NAVER_LOGIN_CLIENT_SECRET");
  return { clientId, clientSecret, ready: Boolean(clientId && clientSecret) };
}
