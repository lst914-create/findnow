"use client";

import Link from "next/link";
import { createPortal } from "react-dom";

type Props = {
  open: boolean;
  feature: string;
  trialAvailable: boolean;
  onTry?: () => void;
  onClose: () => void;
};

export default function ProPaywallModal({ open, feature, trialAvailable, onTry, onClose }: Props) {
  if (!open || typeof document === "undefined") return null;
  // Keep the fixed backdrop outside cards whose hover transform changes its containing block.
  return createPortal(
    <div
      className="fixed inset-0 z-[100000] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pro-paywall-title"
      onClick={(event) => event.stopPropagation()}
    >
      <div className="w-full max-w-md overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl">
        <div className="bg-gradient-to-br from-slate-950 via-indigo-950 to-blue-900 p-6 text-white">
          <div className="flex items-center justify-between">
            <span className="rounded-full bg-blue-400/20 px-3 py-1 text-xs font-black text-blue-100">찾아줘 PRO</span>
            <button onClick={onClose} className="rounded-full p-2 text-white/70 hover:bg-white/10 hover:text-white" aria-label="닫기">✕</button>
          </div>
          <h2 id="pro-paywall-title" className="mt-4 text-2xl font-black">더 깊은 분석이 필요하신가요?</h2>
          <p className="mt-2 text-sm leading-6 text-blue-100/85"><strong className="text-white">{feature}</strong>는 PRO 기능입니다. 무료회원은 기본 시세와 요약 정보를 계속 이용할 수 있습니다.</p>
        </div>
        <div className="space-y-3 p-6">
          <ul className="space-y-2 text-sm text-slate-700">
            <li>✓ 저장된 기간의 상세 실거래 흐름과 평형별 비교</li>
            <li>✓ 최대 3개 단지 비교와 정비사업 상세 분석</li>
            <li>✓ 맞춤 추천 구역 전체 결과 열람</li>
          </ul>
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900">
            현재 로그인과 결제는 데모 상태입니다. 요금제 화면은 안내용이며 실제 구독이 처리되지 않습니다.
          </div>
          {trialAvailable && onTry && (
            <button onClick={onTry} className="w-full rounded-xl bg-blue-600 px-4 py-3 font-extrabold text-white hover:bg-blue-700">
              1회 무료 체험하기
            </button>
          )}
          <Link href="/pricing?role=premium" onClick={onClose} className="block w-full rounded-xl bg-slate-950 px-4 py-3 text-center font-extrabold text-white hover:bg-slate-800">
            PRO 혜택과 요금 안내
          </Link>
          <button onClick={onClose} className="w-full py-2 text-sm font-semibold text-slate-500 hover:text-slate-800">무료 기능 계속 이용</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
