"use client";

import { UserProfile, UserRole } from "@/types/auth";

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

export function getStoredUser(): UserProfile | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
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
