"use client";

import { useState } from "react";
import { disablePush, enablePush, externalBrowserUrl, isPushOn, pushPageUrl, pushSupport } from "@/lib/pushClient";

const HELP = {
  ios: "아이폰은 사파리 아래쪽 공유 버튼 → '홈 화면에 추가'를 누른 뒤, 홈 화면의 찾아줘를 열면 알림을 켤 수 있어요.",
  inapp: "네이버·카카오톡 같은 앱 안에서는 알림을 켤 수 없어요. 브라우저에서 열고 로그인하면 켤 수 있어요.",
  blocked: "브라우저에서 알림이 차단되어 있어요. 브라우저 설정에서 findnow.co.kr의 알림을 허용해 주세요.",
  none: "이 브라우저는 알림을 지원하지 않아요. 크롬이나 삼성 인터넷에서 열어 주세요.",
} as const;

/** 관심 단지 창 위쪽: 사이트를 닫아 두어도 새 거래를 알려 주는 알림 켜기·끄기 */
export default function WatchPushSwitch({ onChange }: { onChange?: (on: boolean) => void }) {
  const [on, setOn] = useState(isPushOn);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const support = pushSupport();
  const external = support === "inapp" ? externalBrowserUrl() : null;

  const copyAddress = async () => {
    try {
      await navigator.clipboard.writeText(pushPageUrl());
      setMessage("주소를 복사했어요. 사파리를 열고 주소창에 붙여 넣어 주세요.");
    } catch {
      setMessage("주소를 복사하지 못했어요. 사파리에서 findnow.co.kr을 열어 주세요.");
    }
  };

  const toggle = async () => {
    setBusy(true);
    setMessage("");
    if (on) {
      await disablePush();
      setOn(false);
      onChange?.(false);
      setMessage("이 기기의 알림을 껐습니다.");
    } else {
      const problem = await enablePush();
      setOn(!problem);
      if (!problem) onChange?.(true);
      setMessage(problem || "알림을 켰습니다. 확인 알림을 보냈어요.");
    }
    setBusy(false);
  };

  return (
    <div className="rounded-2xl border border-blue-100 bg-blue-50 px-4 py-3">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-extrabold text-slate-900">🔔 새 거래 알림 받기</p>
          <p className="mt-0.5 text-xs leading-relaxed text-slate-600">사이트를 닫아 두어도 이 기기로 알려 드려요. 하루 한 번, 낮 12시쯤 모아서 보냅니다.</p>
        </div>
        {(on || support === "ok") && (
          <button type="button" role="switch" aria-checked={on} aria-label="새 거래 알림" disabled={busy} onClick={() => void toggle()}
            className={`relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-50 ${on ? "bg-blue-600" : "bg-slate-300"}`}>
            <span className={`absolute left-0.5 top-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform ${on ? "translate-x-5" : ""}`} />
          </button>
        )}
      </div>
      {!on && support !== "ok" && <p className="mt-2 text-xs font-semibold leading-relaxed text-blue-900">{HELP[support]}</p>}
      {!on && support === "inapp" && (external ? (
        <a href={external} className="mt-3 flex h-11 items-center justify-center rounded-xl bg-blue-600 text-sm font-extrabold text-white hover:bg-blue-500">{external.startsWith("intent:") ? "크롬으로 열기" : "브라우저로 열기"}</a>
      ) : (
        <button type="button" onClick={() => void copyAddress()} className="mt-3 h-11 w-full rounded-xl bg-blue-600 text-sm font-extrabold text-white hover:bg-blue-500">주소 복사하기</button>
      ))}
      {(busy || message) && <p role="status" className="mt-2 text-xs font-semibold text-blue-900">{busy ? "잠시만 기다려 주세요…" : message}</p>}
    </div>
  );
}
