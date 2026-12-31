"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

export type NavSub = { value: string; label: string; href: string };
/** href: 큰 지역만 골라도 볼 화면이 있을 때. 없으면 세부 지역까지 골라야 이동한다 */
export type NavRegion = { value: string; label: string; group?: string; href?: string; subs: NavSub[] };

const box = "w-full cursor-pointer rounded-2xl border border-slate-200 bg-white px-3 py-3 text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:opacity-60";

/** 두 칸(큰 지역 → 세부 지역) 선택. 고르면 바로 그 지역 화면으로 이동한다. */
export default function RegionNavSelect({ regions, top: firstTop = "", sub: firstSub = "", topLabel, subLabel, emptySub, confirm = false }: {
  confirm?: boolean; regions: NavRegion[]; top?: string; sub?: string; topLabel: string; subLabel: string; emptySub: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [top, setTop] = useState(firstTop);
  const [sub, setSub] = useState(firstSub);
  const region = regions.find((r) => r.value === top);
  const go = (href: string) => start(() => router.push(href, { scroll: false }));

  function pickTop(value: string) {
    const next = regions.find((r) => r.value === value);
    setTop(value);
    // 세부 지역이 하나뿐이면(세종) 두 번 고르지 않게 바로 이동한다
    const only = next && !next.href && next.subs.length === 1 ? next.subs[0] : null;
    setSub(only?.value ?? "");
    const href = next?.href ?? only?.href;
    if (!confirm && href) go(href);
  }
  function pickSub(value: string) {
    setSub(value);
    const href = value ? region?.subs.find((s) => s.value === value)?.href : region?.href;
    if (!confirm && href) go(href);
  }

  const target = sub ? region?.subs.find(s => s.value === sub) : region;
  const groups = [...new Set(regions.map((r) => r.group ?? ""))];
  const options = (group: string) => regions.filter((r) => (r.group ?? "") === group).map((r) => <option key={r.value} value={r.value}>{r.label}</option>);
  return (
    <div aria-busy={pending} className="max-w-xl">
      <div className="grid grid-cols-2 gap-2">
        <select aria-label={topLabel} value={top} onChange={(e) => pickTop(e.target.value)} className={box}>
          {!firstTop && <option value="" disabled>{topLabel} 선택</option>}
          {groups.map((g) => (g ? <optgroup key={g} label={g}>{options(g)}</optgroup> : options(g)))}
        </select>
        <select aria-label={subLabel} value={sub} disabled={!region?.subs.length} onChange={(e) => pickSub(e.target.value)} className={box}>
          <option value="" disabled={!region?.href}>{region && !region.subs.length ? emptySub : region?.href ? `${region.label} 전체` : `${subLabel} 선택`}</option>
          {region?.subs.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
      </div>
      {confirm && (
        <button type="button" disabled={!target?.href || pending}
          onClick={() => target?.href && go(target.href)}
          className="mt-3 min-h-12 w-full rounded-2xl bg-indigo-600 px-4 py-3 text-sm font-extrabold text-white hover:bg-indigo-700 disabled:bg-slate-300">
          {pending ? "불러오는 중…" : target ? (sub ? target.label : region?.value + " 전체") + " 찾아보기" : "찾아보기"}
        </button>
      )}
      <p role="status" className={pending ? "mt-2 text-xs font-semibold text-blue-600" : "sr-only"}>{pending ? "불러오는 중…" : ""}</p>
    </div>
  );
}
