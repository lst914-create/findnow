"use client";

import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { setCompareIds, useWatchlist } from "@/lib/watchlistStore";
import { MAX_COMPARE_COUNT } from "@/types/watchlist";
import { getStoredUser } from "@/lib/authStore";
import { canUse } from "@/lib/planAccess";
import { knownApartment } from "@/lib/aptCatalog";
import { compareHref, openComparePicker } from "@/lib/compareFlow";
import ProPaywallModal from "@/components/ProPaywallModal";

/**
 * 비교 담기 버튼. 첫 단지를 담으면 비교 상대를 고르는 창이 열리고, 두 번째를 담으면 바로 비교 결과로 간다.
 * children을 주면 상태별 기본 문구 대신 그 내용을 보여 준다.
 */
export default function CompareButton({ aptId, className, onAdded, children }: {
  aptId: string; className?: string; onAdded?: () => void; children?: (selected: boolean) => ReactNode;
}) {
  const router = useRouter();
  const { compareState } = useWatchlist();
  const [full, setFull] = useState(false);
  const [paywall, setPaywall] = useState(false);
  const ids = compareState.selectedIds;
  const selected = ids.includes(aptId);

  const commit = (next: string[]) => {
    setCompareIds(next);
    onAdded?.();
    if (next.length > 1) router.push(compareHref(next));
    else openComparePicker();
  };

  const click = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (selected) {
      onAdded?.();
      if (ids.length > 1) router.push(compareHref(ids));
      else openComparePicker();
    } else if (ids.length < 2 || (ids.length < MAX_COMPARE_COUNT && canUse("compare_3", getStoredUser()))) commit([...ids, aptId]);
    else setFull(true);
  };

  const label = selected ? (ids.length > 1 ? "비교 보기" : "단지 고르기") : ids.length === 1 ? "이 단지와 비교" : "비교 담기";

  return (
    <>
      <button type="button" onClick={click} aria-pressed={selected} className={className}>
        {children ? children(selected) : <>⚖️ {label}</>}
      </button>
      {full && createPortal(
        <div className="fixed inset-0 z-[3000] flex items-end justify-center bg-slate-950/50 p-4 sm:items-center" onClick={(e) => { e.stopPropagation(); setFull(false); }}>
          <div role="dialog" aria-modal="true" aria-label="비교 단지 바꾸기" className="w-full max-w-sm rounded-3xl bg-white p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <p className="text-base font-extrabold text-slate-900">이미 {ids.length}곳을 담았어요</p>
            <p className="mt-1 text-sm text-slate-500">{ids.map((id) => knownApartment(id)?.name).filter(Boolean).join(", ")}</p>
            <div className="mt-4 grid gap-2">
              <button type="button" onClick={() => { setFull(false); commit([aptId]); }} className="rounded-2xl bg-indigo-600 py-3 text-sm font-bold text-white">이 단지로 새로 비교하기</button>
              <button type="button" onClick={() => { setFull(false); router.push(compareHref(ids)); }} className="rounded-2xl border border-slate-200 py-3 text-sm font-bold text-slate-700">담아 둔 비교 보기</button>
              {ids.length < MAX_COMPARE_COUNT && (
                <button type="button" onClick={() => { setFull(false); setPaywall(true); }} className="py-2 text-sm font-bold text-indigo-600">3곳 한 번에 비교 (PRO)</button>
              )}
              <button type="button" onClick={() => setFull(false)} className="py-1 text-sm text-slate-400">닫기</button>
            </div>
          </div>
        </div>, document.body)}
      <ProPaywallModal open={paywall} feature="3개 단지 비교" trialAvailable={false} onClose={() => setPaywall(false)} />
    </>
  );
}
