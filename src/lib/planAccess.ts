import type { UserProfile } from "@/types/auth";

const PRO_TRIAL_KEY = "chajwo_pro_trial_used_v1";

export function hasProAccess(user: UserProfile | null | undefined): boolean {
  return user?.role === "premium" || user?.role === "realtor";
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
