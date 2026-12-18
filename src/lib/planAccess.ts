import type { UserProfile } from "@/types/auth";
import type { FeatureKey } from "@/lib/entitlements";
import { hasFeature } from "@/lib/membershipClient";

const PRO_TRIAL_KEY = "chajwo_pro_trial_used_v1";

/** 기능별 권한. 서버가 확인한 멤버십 기준이다 (브라우저에 저장된 등급은 데모 표시용). */
export function canUse(key: FeatureKey, user?: UserProfile | null): boolean {
  return hasFeature(key, user?.role);
}

/** PRO 심층 기능 전체 (리포트·심화 레이어 등). 기존 호출부 호환용. */
export function hasProAccess(user?: UserProfile | null): boolean {
  return canUse("pro_reports", user);
}

export function hasProTrialAvailable(): boolean {
  if (typeof window === "undefined") return false;
  return localStorage.getItem(PRO_TRIAL_KEY) !== "used";
}

export function claimOneTimeProTrial(): boolean {
  if (!hasProTrialAvailable()) return false;
  localStorage.setItem(PRO_TRIAL_KEY, "used");
  return true;
}
