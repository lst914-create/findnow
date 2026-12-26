"use client";

import { useEffect, useState } from "react";
import type { DevelopmentResponse } from "@/lib/developmentNearby";

const TABS = [["rail", "철도"], ["road", "도로"], ["build", "건설"]] as const;
type Tab = (typeof TABS)[number][0];
const LIST_SIZE = 5;
const distance = (m: number) => (m < 1000 ? `${m.toLocaleString()}m` : `${(m / 1000).toFixed(1)}km`);

/** 주변 개발호재. 반경 안에 계획이 하나도 없는 단지에는 나오지 않는다. */
export default function DevelopmentSection({ aptId }: { aptId: string }) {
  const [loaded, setLoaded] = useState<{ aptId: string; data: DevelopmentResponse } | null>(null);
  const [chosen, setChosen] = useState<Tab | null>(null);
  const [all, setAll] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch(`/api/development?aptId=${encodeURIComponent(aptId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: DevelopmentResponse | null) => { if (alive && data) setLoaded({ aptId, data }); }, () => undefined);
    return () => { alive = false; };
  }, [aptId]);

  const data = loaded?.aptId === aptId ? loaded.data : null;
  const tabs = data ? TABS.filter(([key]) => data[key].length) : [];
  if (!data || !tabs.length) return null;
  const tab = tabs.find(([key]) => key === chosen)?.[0] ?? tabs[0][0];
  const items = data[tab];
  const shown = all ? items : items.slice(0, LIST_SIZE);

  return (
    <section aria-label="주변 개발호재" className="rounded-3xl border border-slate-200 bg-white px-5 py-6 shadow-sm sm:px-6">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-extrabold text-slate-900">🚧 주변 개발호재</h2>
        <span className="shrink-0 text-xs text-slate-500">반경 {data.radiusM / 1000}km 이내</span>
      </div>
      <div role="group" aria-label="개발 종류" className="mt-3 flex gap-5 border-b border-slate-200">
        {tabs.map(([key, label]) => (
          <button key={key} type="button" aria-pressed={key === tab} onClick={() => { setChosen(key); setAll(false); }} className={`-mb-px border-b-2 py-3 text-sm ${key === tab ? "border-slate-900 font-extrabold text-slate-900" : "border-transparent font-semibold text-slate-500"}`}>
            {label} <span className="text-xs font-semibold text-slate-500">{data[key].length}</span>
          </button>
        ))}
      </div>
      <ul>
        {shown.map((item, i) => (
          <li key={`${item.name}${i}`} className="flex items-start justify-between gap-3 border-b border-slate-100 py-3.5">
            <div className="min-w-0">
              <p className="break-keep text-sm font-bold text-slate-900 [overflow-wrap:anywhere]">{item.name}</p>
              <p className="mt-0.5 break-keep text-xs text-slate-500">{item.detail}</p>
            </div>
            <span className="shrink-0 pt-0.5 text-sm tabular-nums text-slate-600">{distance(item.distanceM)}</span>
          </li>
        ))}
      </ul>
      {items.length > shown.length && <button type="button" onClick={() => setAll(true)} className="mt-3 w-full rounded-xl bg-slate-100 py-2.5 text-sm font-bold text-slate-700">{items.length}건 모두 보기</button>}
      <p className="mt-4 break-keep text-xs leading-5 text-slate-500">
        거리는 직선거리예요. 계획과 개통 시기는 바뀔 수 있으니 계약 전에 꼭 다시 확인하세요.<br />
        {tab === "build" ? "자료: 지자체 정비사업 고시" : <>{data.checked.replaceAll("-", ".")} 확인 · 자료: <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="underline">© OpenStreetMap 기여자</a></>}
      </p>
    </section>
  );
}
