"use client";

import { useEffect, useState } from "react";
import { SIDO_LIST, SIGUNGU_MAP } from "@/lib/regionData";

/** "서울 강남구" 같은 노출 지역을 시·도 / 시·군·구 두 칸으로 고른다. 시·군·구를 비우면 시·도 전체. */
export function RegionSelect({ value, onChange }: { value: string; onChange: (region: string) => void }) {
  const [sido, sigungu = ""] = value.split(" ");
  const sidoOk = SIDO_LIST.some((s) => s.code === sido && s.code !== "전체");
  const current = sidoOk ? sido : "";
  const districts = current ? SIGUNGU_MAP[current] || [] : [];
  const field = "w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm disabled:bg-slate-50 disabled:text-slate-400";
  return (
    <div>
      <p className="mb-1.5 text-xs font-bold text-slate-500">📍 노출 지역 (시·도 / 시·군·구)</p>
      <div className="grid grid-cols-2 gap-2">
        <select required aria-label="노출 시·도" value={current} onChange={(e) => onChange(e.target.value)} className={field}>
          <option value="">시·도 선택</option>
          {SIDO_LIST.filter((s) => s.code !== "전체").map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
        </select>
        <select aria-label="노출 시·군·구" value={districts.includes(sigungu) ? sigungu : ""} disabled={!current} onChange={(e) => onChange(e.target.value ? `${current} ${e.target.value}` : current)} className={field}>
          <option value="">{current ? `${current} 전체` : "시·군·구"}</option>
          {districts.map((d) => <option key={d} value={d}>{d}</option>)}
        </select>
      </div>
    </div>
  );
}

type Apt = { id: string; name: string; region: string; district: string };

/** 단지 이름으로 검색해 매물·배너 대상 아파트를 고른다 (노출 지역이 정해져 있으면 그 안에서). */
export function ApartmentPicker({ region, value, onPick, placeholder = "단지 이름 검색 (예: 래미안, 유보라)" }: {
  region: string; value: Apt | null; onPick: (apt: Apt | null) => void; placeholder?: string;
}) {
  const [q, setQ] = useState("");
  const [items, setItems] = useState<Apt[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) return;
    const abort = new AbortController();
    const timer = setTimeout(() => {
      setLoading(true);
      fetch(`/api/apartment/search?q=${encodeURIComponent(term)}&region=${encodeURIComponent(region)}`, { signal: abort.signal })
        .then((r) => r.json())
        .then((d) => setItems(d.items || []))
        .catch(() => undefined)
        .finally(() => setLoading(false));
    }, 250);
    return () => { clearTimeout(timer); abort.abort(); };
  }, [q, region]);

  if (value) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3">
        <span className="text-lg">🏢</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-black text-slate-900">{value.name}</span>
          <span className="block truncate text-xs text-slate-500">{value.region} {value.district}</span>
        </span>
        <button type="button" onClick={() => { onPick(null); setQ(""); setItems([]); }} className="shrink-0 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 transition active:scale-95">변경</button>
      </div>
    );
  }
  const term = q.trim();
  return (
    <div>
      <p className="mb-1.5 text-xs font-bold text-slate-500">🏢 대상 아파트 단지{region ? ` (${region} 안에서 검색)` : ""}</p>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} aria-label="대상 아파트 단지 검색" className="w-full rounded-xl border border-slate-200 px-4 py-3" />
      {term.length >= 2 && (
        <ul className="mt-2 max-h-60 divide-y overflow-auto rounded-xl border border-slate-200 bg-white">
          {loading && !items.length && <li className="px-4 py-3 text-sm text-slate-400">찾는 중…</li>}
          {!loading && !items.length && <li className="px-4 py-3 text-sm text-slate-500">{region ? `${region}에서 ` : ""}&lsquo;{term}&rsquo; 단지를 찾지 못했습니다.{region ? " 노출 지역을 넓혀 보세요." : ""}</li>}
          {items.map((a) => (
            <li key={a.id}>
              <button type="button" onClick={() => onPick(a)} className="flex w-full items-baseline gap-2 px-4 py-2.5 text-left transition hover:bg-slate-50 active:scale-[0.99]">
                <span className="text-sm font-bold text-slate-900">{a.name}</span>
                <span className="truncate text-xs text-slate-500">{a.region} {a.district}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {term.length < 2 && <p className="mt-1 text-xs text-slate-400">단지 이름을 두 글자 이상 입력하면 목록이 나옵니다. 고른 단지의 상세 페이지에 매물이 노출됩니다.</p>}
    </div>
  );
}
