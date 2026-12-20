"use client";

import type { PaidPlan } from "@/lib/entitlements";

// 회원가입 창에서 유료 유형을 고르고 가입하면, 가입 직후 멤버십 신청·결제 창을 이어서 연다.
// 카카오·네이버 가입은 다른 사이트에 갔다 오므로 sessionStorage에 잠시 적어 둔다.
const KEY = "findnow_pending_plan";
const TTL_MS = 30 * 60 * 1000;
export const PENDING_PLAN_EVENT = "findnow-pending-plan";

export type PendingPlan = { plan: PaidPlan; cycle: "monthly" | "yearly"; at: number };

export function savePendingPlan(plan: PaidPlan, cycle: "monthly" | "yearly") {
  try { sessionStorage.setItem(KEY, JSON.stringify({ plan, cycle, at: Date.now() })); } catch { /* 저장 불가면 이어가기만 생략 */ }
}

export function readPendingPlan(): PendingPlan | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(KEY) || "null") as PendingPlan | null;
    if (!value || !["premium", "realtor", "business"].includes(value.plan) || Date.now() - value.at > TTL_MS) { clearPendingPlan(); return null; }
    return value;
  } catch { return null; }
}

export function clearPendingPlan() {
  try { sessionStorage.removeItem(KEY); } catch { /* 무시 */ }
}

/** 이미 로그인된 상태에서 이어가기를 바로 시작한다 (이메일 가입). */
export function resumePendingPlan() {
  window.dispatchEvent(new Event(PENDING_PLAN_EVENT));
}
