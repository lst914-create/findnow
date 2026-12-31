"use client";

import { useState } from "react";
import { useMembership } from "@/lib/membershipClient";

const ROLES = [
  { role: "general", label: "일반 회원", href: "" },
  { role: "premium", label: "유료 회원", href: "" },
  { role: "realtor", label: "공인중개사", href: "/dashboard/realtor" },
  { role: "business", label: "소상공인", href: "/dashboard/merchant" },
] as const;

/** 테스트 계정에게만 보이는 역할 바꾸기. 중개사·소상공인은 바꾸면 바로 파트너 센터로 간다. */
export default function TestRolePanel() {
  const { member } = useMembership();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!member?.test_account) return null;
  const now = member.status === "active" ? member.plan : "general";

  async function change(role: string, href: string) {
    setBusy(true); setError("");
    const response = await fetch("/api/membership/test-role", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ role }) }).catch(() => null);
    if (!response?.ok) {
      const data = await response?.json().catch(() => null) as { error?: string } | null;
      setError(data?.error || "역할을 바꾸지 못했습니다."); setBusy(false);
      return;
    }
    if (href) window.location.assign(href); else window.location.reload();
  }

  return (
    <div className="rounded-2xl border-2 border-violet-300 bg-violet-50 p-4 text-sm text-violet-950">
      <p className="font-black">테스트 계정 · 역할 바꾸기</p>
      <p className="mt-1 text-xs leading-5">누르면 결제 없이 바로 바뀌어요. 테스트로 올린 매물과 쿠폰은 이 계정으로 로그인했을 때만 보여요.</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {ROLES.map((r) => (
          <button key={r.role} type="button" disabled={busy} aria-pressed={now === r.role} onClick={() => void change(r.role, r.href)}
            className={`rounded-xl py-2.5 text-sm font-bold disabled:opacity-50 ${now === r.role ? "bg-violet-600 text-white" : "border border-violet-300 bg-white"}`}>
            {r.label}{now === r.role ? " (지금)" : ""}
          </button>
        ))}
      </div>
      {error && <p role="alert" className="mt-2 text-xs font-bold text-rose-700">{error}</p>}
    </div>
  );
}
