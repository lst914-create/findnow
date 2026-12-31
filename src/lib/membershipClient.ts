"use client";

// 브라우저 쪽 멤버십 상태. 권한은 서버(/api/membership/me)가 회원 원장으로 계산한 값만 쓴다.
// localStorage 등급(데모 계정)으로는 유료 기능이 열리지 않는다.
import { useEffect, useState } from "react";
import type { FeatureKey, PaidPlan } from "@/lib/entitlements";
import { setTestView } from "@/lib/testView";

export type MembershipStatus = "pending" | "active" | "grace" | "expired" | "canceled" | "suspended";
export type MembershipPayment = { id: string; kind: "payment" | "refund"; amount: number; method: string; cycle: "monthly" | "yearly" | null; paid_at: string; period_start: string | null; period_end: string | null };
export type Membership = {
  id: string; plan: PaidPlan; cycle: "monthly" | "yearly"; name: string; email: string; phone: string; partner_id: string | null;
  status: MembershipStatus; features: FeatureKey[]; period_start: string | null; period_end: string | null; days_left: number | null;
  auto_renew: boolean; renewal_requested_at: string | null; amount_due: number; payments: MembershipPayment[]; created_at: string;
  /** 관리자가 지정한 테스트 계정 */
  test_account?: boolean;
  /** 토스페이먼츠 결제 주문 (가상계좌 입금 대기 등) */
  pending_order?: {
    order_id: string; amount: number; cycle: "monthly" | "yearly"; method: string; status: "ready" | "waiting_deposit" | "paid" | "failed"; created_at: string;
    virtual_account: { bank: string; account_number: string; due_date: string; customer_name: string } | null;
  } | null;
};

export const MEMBERSHIP_EVENT = "findnow-membership-change";
let current: { member: Membership | null; features: Set<FeatureKey>; loaded: boolean } = { member: null, features: new Set(), loaded: false };
let inflight: Promise<void> | null = null;

function publish(member: Membership | null) {
  current = { member, features: new Set(member?.features || []), loaded: true };
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(MEMBERSHIP_EVENT));
    // 기존 화면들은 로그인 변경 이벤트로 권한을 다시 계산하므로 같이 알린다.
    window.dispatchEvent(new Event("chajwo-auth-change"));
  }
}

export function refreshMembership(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  inflight ||= fetch("/api/membership/me", { cache: "no-store", credentials: "same-origin" })
    .then((response) => (response.ok ? response.json() : { member: null }))
    .then((data: { member: Membership | null }) => { setTestView(Boolean(data.member?.test_account)); publish(data.member); })
    .catch(() => publish(current.member))
    .finally(() => { inflight = null; });
  return inflight;
}

export function setMembership(member: Membership | null) { publish(member); }
export function getMembership() { return current.member; }
export function membershipLoaded() { return current.loaded; }

/** 데모 계정으로 유료 화면을 시연할 때만 켠다 (운영 환경에서는 켜지 말 것). */
const DEMO_ENTITLEMENTS = process.env.NEXT_PUBLIC_DEMO_ENTITLEMENTS === "1";

export function hasFeature(key: FeatureKey, demoRole?: string | null): boolean {
  if (typeof window !== "undefined" && !current.loaded && !inflight) void refreshMembership();
  if (current.features.has(key)) return true;
  return DEMO_ENTITLEMENTS && (demoRole === "premium" || demoRole === "realtor");
}

export function useMembership() {
  const [state, setState] = useState(current);
  useEffect(() => {
    const sync = () => setState(current);
    window.addEventListener(MEMBERSHIP_EVENT, sync);
    if (!current.loaded) void refreshMembership(); else sync();
    return () => window.removeEventListener(MEMBERSHIP_EVENT, sync);
  }, []);
  return { member: state.member, features: state.features, loaded: state.loaded, refresh: refreshMembership };
}

export async function updateMembership(action: "request_renewal" | "cancel_auto_renew" | "resume_auto_renew") {
  const response = await fetch("/api/membership/me", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "요청을 처리하지 못했습니다.");
  publish(data.member);
  return data.member as Membership;
}

export async function linkMembership(memberId: string, accessKey: string) {
  const response = await fetch("/api/membership/session", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ memberId, accessKey }) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "멤버십을 연결하지 못했습니다.");
  publish(data.member);
  return data.member as Membership;
}

export async function unlinkMembership() {
  await fetch("/api/membership/session", { method: "DELETE" });
  publish(null);
}

export const STATUS_LABEL: Record<MembershipStatus, string> = {
  pending: "결제 확인 대기", active: "이용 중", grace: "만료 · 연장 유예", expired: "만료", canceled: "해지", suspended: "이용 정지",
};
