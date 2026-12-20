"use client";

import { useEffect, useState } from "react";
import MembershipApplyModal from "@/components/MembershipApplyModal";
import { getStoredUser, isRealAccount, syncServerSession } from "@/lib/authStore";
import { clearPendingPlan, PENDING_PLAN_EVENT, readPendingPlan, type PendingPlan } from "@/lib/pendingPlan";

// 회원가입 창에서 유료 유형(PRO·공인중개사·학원/식당)을 고르고 가입했다면,
// 가입이 끝나자마자 같은 정보로 멤버십 신청·결제 창을 띄운다 (일반 가입 후 다시 신청하지 않아도 되게).
export default function PendingPlanResume() {
  const [pending, setPending] = useState<PendingPlan | null>(null);
  const [prefill, setPrefill] = useState<{ name?: string; email?: string; phone?: string }>({});

  useEffect(() => {
    let cancelled = false;
    const tryOpen = async () => {
      const plan = readPendingPlan();
      if (!plan) return;
      // 카카오·네이버에서 돌아온 직후에는 서버 세션을 먼저 맞춘다
      let user = getStoredUser();
      if (!isRealAccount(user)) user = (await syncServerSession().catch(() => ({ user: null }))).user;
      if (cancelled) return;
      if (!user || !isRealAccount(user)) { clearPendingPlan(); return; } // 가입을 취소했거나 실패
      clearPendingPlan();
      setPrefill({ name: user.name, email: user.email, phone: user.phone });
      setPending(plan);
    };
    void tryOpen();
    const onEvent = () => void tryOpen();
    window.addEventListener(PENDING_PLAN_EVENT, onEvent);
    return () => { cancelled = true; window.removeEventListener(PENDING_PLAN_EVENT, onEvent); };
  }, []);

  if (!pending) return null;
  return <MembershipApplyModal key={pending.at} plan={pending.plan} cycle={pending.cycle} prefill={prefill} open onClose={() => setPending(null)} />;
}
