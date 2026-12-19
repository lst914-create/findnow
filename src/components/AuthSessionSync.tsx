"use client";

import { useEffect, useState } from "react";
import { syncServerSession } from "@/lib/authStore";

const ERRORS: Record<string, string> = {
  canceled: "로그인을 취소했습니다.",
  state: "로그인 확인 시간이 지났습니다. 다시 시도해 주세요.",
  failed: "간편 로그인에 실패했습니다. 잠시 후 다시 시도해 주세요.",
  storage: "회원 저장소에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.",
  kakao_not_ready: "카카오 로그인을 준비하고 있습니다. 이메일로 가입해 주세요.",
  naver_not_ready: "네이버 로그인을 준비하고 있습니다. 카카오나 이메일로 가입해 주세요.",
};
const VIA: Record<string, string> = { kakao: "카카오", naver: "네이버" };

// 모든 페이지에서 한 번: 서버 로그인 세션을 화면 상태와 맞추고, 간편 로그인 결과를 알려 준다.
export default function AuthSessionSync() {
  const [toast, setToast] = useState<{ text: string; tone: "ok" | "error" } | null>(null);

  useEffect(() => {
    const url = new URL(window.location.href);
    const result = url.searchParams.get("auth");
    const error = url.searchParams.get("auth_error");
    const via = VIA[url.searchParams.get("via") || ""] || "";
    if (result || error) {
      ["auth", "auth_error", "via"].forEach((key) => url.searchParams.delete(key));
      window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
    }
    syncServerSession()
      .then(({ user }) => {
        if (result && user) setToast({ text: result === "joined" ? `🎉 ${via} 간편가입이 완료되었습니다. ${user.name}님, 환영합니다!` : `${user.name}님, ${via} 계정으로 로그인했습니다.`, tone: "ok" });
      })
      .catch(() => undefined)
      .then(() => {
        if (error) setToast({ text: ERRORS[error] || ERRORS.failed, tone: "error" });
      });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  if (!toast) return null;
  return (
    <div role="status" className={`fixed left-1/2 top-4 z-[200] -translate-x-1/2 rounded-2xl px-5 py-3 text-sm font-bold shadow-xl ${toast.tone === "ok" ? "bg-emerald-600 text-white" : "bg-slate-900 text-white"}`}>
      {toast.text}
    </div>
  );
}
