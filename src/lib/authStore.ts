"use client";

import { UserProfile, UserRole } from "@/types/auth";
import { refreshMembership } from "@/lib/membershipClient";

const STORAGE_KEY = "chajwo_auth_user_v1";

export const DEMO_ACCOUNTS: Record<UserRole, UserProfile> = {
  general: {
    id: "demo_general_01",
    email: "user@example.invalid",
    name: "홍길동",
    role: "general",
    provider: "email",
    createdAt: "2026-01-15",
  },
  premium: {
    id: "demo_premium_01",
    email: "pro_demo@example.invalid",
    name: "김프로",
    role: "premium",
    provider: "kakao",
    createdAt: "2026-02-01",
    subscription: {
      plan: "yearly",
      expiresAt: "2027-02-01",
      autoRenew: true,
    },
  },
  realtor: {
    id: "demo_realtor_01",
    email: "realtor_demo@example.invalid",
    name: "박대표 (한강공인)",
    role: "realtor",
    provider: "naver",
    createdAt: "2025-11-20",
    realtorInfo: {
      agencyName: "한강자이 공인중개사사무소",
      licenseNumber: "데모·미인증",
      contact: "",
      targetRegion: "서울 서초구 반포동",
      isVerified: false,
    },
  },
  business: {
    id: "demo_business_01",
    email: "partner_demo@example.invalid",
    name: "이원장 (매쓰마스터)",
    role: "business",
    provider: "google",
    createdAt: "2026-03-10",
    businessInfo: {
      category: "학원/교육",
      businessName: "매쓰마스터 수학학원 반포본원",
      businessNumber: "데모·미인증",
      location: "서울 서초구 신반포로 15",
      phone: "",
      isVerified: false,
    },
  },
};

/** 회원 유형별 화면 미리보기(가짜 데모 계정)는 개발 중이거나 데모 모드에서만 쓴다. 운영에서는 실제 로그인처럼 보여 혼란을 준다. */
export const DEMO_PREVIEW_ENABLED = process.env.NODE_ENV !== "production" || process.env.NEXT_PUBLIC_DEMO_ENTITLEMENTS === "1";

export function getStoredUser(): UserProfile | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const user: UserProfile | null = raw ? JSON.parse(raw) : null;
    // 예전에 미리보기 버튼으로 남은 데모 계정은 운영에서 로그인으로 치지 않고 지운다
    if (user && !DEMO_PREVIEW_ENABLED && String(user.id || "").startsWith("demo_")) {
      localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return user;
  } catch {
    return null;
  }
}

export function saveStoredUser(user: UserProfile | null) {
  if (typeof window === "undefined") return;
  try {
    if (user) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(user));
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
    // Storage event for reactive UI
    window.dispatchEvent(new Event("chajwo-auth-change"));
  } catch (e) {
    console.error("Failed to save auth state:", e);
  }
}

/** 진짜 계정(카카오·네이버·이메일)은 서버 세션이 기준이다. 체험용 계정은 이 브라우저에만 있다. */
export const isRealAccount = (user: UserProfile | null) => Boolean(user?.id?.startsWith("acc_"));

export type AuthProviders = { kakao: boolean; naver: boolean };
let providersCache: AuthProviders | null = null;

/** 서버 세션을 읽어 화면의 로그인 상태를 맞춘다. 세션이 끝났으면 저장된 계정을 지운다. */
export async function syncServerSession(): Promise<{ user: UserProfile | null; providers: AuthProviders }> {
  const response = await fetch("/api/auth/me", { cache: "no-store", credentials: "same-origin" });
  const data = (await response.json()) as { user: UserProfile | null; providers: AuthProviders };
  providersCache = data.providers;
  const stored = getStoredUser();
  if (data.user) {
    if (JSON.stringify(stored) !== JSON.stringify(data.user)) saveStoredUser(data.user);
  } else if (isRealAccount(stored)) {
    saveStoredUser(null);
  }
  return data;
}

export function getCachedProviders() {
  return providersCache;
}

export async function signOut() {
  const stored = getStoredUser();
  saveStoredUser(null);
  if (isRealAccount(stored)) {
    // 로그인이 살아 있을 때 이 브라우저의 알림부터 끈다
    await import("@/lib/pushClient").then((push) => push.disablePush()).catch(() => undefined);
    await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" }).catch(() => undefined);
    // 계정에 연결된 유료 권한(관리자 무료 부여 등)도 함께 닫는다
    await refreshMembership();
  }
}

/** 카카오·네이버 로그인 화면으로 이동한다. 끝나면 지금 보던 페이지로 돌아온다. */
export function startSocialLogin(provider: "kakao" | "naver") {
  const returnTo = `${window.location.pathname}${window.location.search}`.replace(/([?&])(auth|auth_error|via)=[^&]*/g, "$1").replace(/[?&]+$/, "");
  // 카카오·네이버 화면으로 나갔다 와야 하므로 라우터가 아닌 전체 페이지 이동을 쓴다.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  window.location.href = `/api/auth/social/${provider}?returnTo=${encodeURIComponent(returnTo || "/")}`;
}
