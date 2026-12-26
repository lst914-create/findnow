"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { clearCompare, setCompareIds, useWatchlist } from "@/lib/watchlistStore";
import { useApartments } from "@/lib/aptCatalog";
import { compareHref, onComparePicker, onMapCard, pendingPickerPath, withAnd } from "@/lib/compareFlow";
import ComparePicker from "@/components/compare/ComparePicker";

/** 담은 단지를 보여 주는 하단 바와, 비교 상대를 고르는 창. 지도를 계속 만질 수 있게 배경을 덮지 않는다. */
export default function CompareTray() {
  const router = useRouter();
  const pathname = usePathname();
  const { compareState } = useWatchlist();
  // 창을 연 주소를 기억해 두어, 다른 화면으로 가면 저절로 닫힌다
  const [openPath, setOpenPath] = useState(pendingPickerPath);
  const open = openPath === pathname;
  const close = () => setOpenPath("");
  const [mapCard, setMapCard] = useState(false);

  useEffect(() => onComparePicker(() => setOpenPath(window.location.pathname)), []);
  useEffect(() => onMapCard((shown) => { setMapCard(shown); if (shown) setOpenPath(""); }), []);

  const ids = compareState.selectedIds;
  const { apts } = useApartments(ids);
  const onMap = pathname === "/" || pathname === "/search";
  if (!apts.length || mapCard || !(onMap || pathname.startsWith("/apt/"))) return null;

  if (open && apts.length === 1) {
    return (
      <section aria-label="비교할 단지 고르기" className="fixed inset-x-2 bottom-[4.5rem] z-[45] max-h-[62vh] overflow-y-auto rounded-3xl border border-slate-200 bg-white p-4 shadow-2xl md:inset-x-auto md:bottom-6 md:left-1/2 md:w-[26rem] md:-translate-x-1/2">
        <div className="mb-3 flex items-start justify-between gap-3">
          <h2 className="min-w-0 text-base font-extrabold leading-snug text-slate-900">{withAnd(apts[0].name)} 무엇을 비교할까요?</h2>
          <button type="button" onClick={close} aria-label="닫기" className="-mr-1 -mt-1 shrink-0 p-1 text-xl leading-none text-slate-400">×</button>
        </div>
        <ComparePicker base={apts[0]} exclude={ids} onPick={(id) => { const next = [apts[0].id, id]; setCompareIds(next); close(); router.push(compareHref(next)); }}>
          {onMap && <button type="button" onClick={close} className="mt-3 w-full rounded-2xl bg-slate-100 py-2.5 text-sm font-bold text-slate-700">지도에서 직접 고르기</button>}
        </ComparePicker>
      </section>
    );
  }

  return (
    <div className={`pointer-events-none fixed inset-x-2 z-40 flex justify-center md:bottom-6 ${onMap ? "bottom-[8.25rem]" : "bottom-20"}`}>
    <div className="pointer-events-auto flex min-w-0 max-w-lg items-center gap-2 rounded-full border border-indigo-200 bg-white py-1.5 pl-4 pr-1.5 shadow-xl">
      <span className="min-w-0 truncate text-xs font-bold text-slate-800">⚖️ {apts.map((a) => a.name).join(" · ")}</span>
      <button type="button" onClick={() => (apts.length > 1 ? router.push(compareHref(ids)) : setOpenPath(pathname))} className="shrink-0 rounded-full bg-indigo-600 px-3.5 py-2 text-xs font-extrabold text-white">
        {apts.length > 1 ? "비교 보기" : "비교할 단지 고르기"}
      </button>
      <button type="button" onClick={clearCompare} aria-label="비교 비우기" className="shrink-0 px-2 text-lg leading-none text-slate-400">×</button>
    </div>
    </div>
  );
}
