"use client";

import { useDeferredValue, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Apartment } from "@/lib/apartments";
import { loadAllApartments, loadMapRegions, loadRegionApartments } from "@/lib/aptCatalog";
import { squashName, suggestApartments } from "@/lib/aptNameMatch";
import { fetchMarkerPrices } from "@/lib/apartmentTransactionsClient";
import { isRentalOnlyApt } from "@/lib/representativePrice";
import { eok } from "@/lib/compareAnalysis";
import RegionPicker from "@/components/compare/RegionPicker";

function meters(a: Apartment, b: Apartment) {
  const x = (Number(b.lng) - Number(a.lng)) * 88800, y = (Number(b.lat) - Number(a.lat)) * 111000;
  return Math.hypot(x, y);
}

/** 3km 안의 가까운 단지. 규모가 있는 단지를 먼저 보고, 없으면 작은 단지도 넣는다. */
async function nearbyCandidates(base: Apartment, exclude: string[]) {
  const lat = Number(base.lat), lng = Number(base.lng);
  if (!lat || !lng) return [];
  const regions = (await loadMapRegions()).filter(({ box }) => box && box[0] <= lat + 0.03 && box[2] >= lat - 0.03 && box[1] <= lng + 0.035 && box[3] >= lng - 0.035);
  const pool = (await Promise.all(regions.map(loadRegionApartments))).flat();
  const skip = new Set(exclude);
  const near: Array<{ apt: Apartment; dist: number }> = [];
  for (const apt of pool) {
    if (!apt.lat || !apt.lng || skip.has(apt.id) || Math.abs(Number(apt.lat) - Number(base.lat)) > 0.03) continue;
    const dist = meters(base, apt);
    if (dist > 3000 || isRentalOnlyApt(apt) || squashName(apt.name) === squashName(base.name)) continue;
    near.push({ apt, dist });
  }
  near.sort((a, b) => a.dist - b.dist);
  const big = near.filter(({ apt }) => apt.household_count >= 100);
  return (big.length >= 4 ? big : near).slice(0, 14);
}

type Suggestion = { apt: Apartment; dist: number; price: number; pyeong?: number; similar?: boolean };

/** 비교 상대 고르기: 가까운 단지 추천 + 이름 검색 + 지역에서 고르기. children은 지역 버튼 바로 위에 놓인다. */
export default function ComparePicker({ base, exclude, onPick, children }: { base?: Apartment; exclude: string[]; onPick: (id: string) => void; children?: ReactNode }) {
  const [text, setText] = useState("");
  const [byRegion, setByRegion] = useState(false);
  const query = useDeferredValue(text.trim());
  const [near, setNear] = useState<Suggestion[] | null>(null);
  const excludeKey = exclude.join(",");

  useEffect(() => {
    if (!base) return;
    let alive = true;
    void nearbyCandidates(base, excludeKey.split(",")).then((candidates) => fetchMarkerPrices([base, ...candidates.map(({ apt }) => apt)].map((apt) => ({ id: apt.id, region: apt.region, areaSqm: apt.area_sqm })))
      .then(({ prices }): Suggestion[] => {
        // 같은 평형끼리 비교할 수 있도록 대표 평형이 비슷한 단지를 먼저, 그 안에서는 가까운 순으로 추천한다
        const area = Number(prices[base.id]?.sale?.areaSqm || 0);
        return candidates
          .map((c) => {
            const sale = prices[c.apt.id]?.sale;
            return { ...c, price: Number(sale?.amount || 0), pyeong: sale?.pyeong, similar: area > 0 && Math.abs(Number(sale?.areaSqm || 0) - area) <= 3 };
          })
          .filter((c) => c.price > 0)
          .sort((a, b) => Number(b.similar) - Number(a.similar));
      })
      .catch((): Suggestion[] => candidates.map((c) => ({ ...c, price: 0 }))))
      .catch((): Suggestion[] => [])
      .then((list) => { if (alive) setNear(list.slice(0, 3)); });
    return () => { alive = false; };
  }, [base, excludeKey]);

  const [catalog, setCatalog] = useState<Apartment[] | null>(null);
  const wantCatalog = () => { if (!catalog) void loadAllApartments().then(setCatalog, () => undefined); };
  const found = useMemo(
    () => (query.length < 2 || !catalog ? [] : suggestApartments(query, catalog, 8).filter((a) => !excludeKey.split(",").includes(a.id)).slice(0, 5)),
    [query, excludeKey, catalog],
  );

  const row = (apt: Apartment, detail: string) => (
    <li key={apt.id}>
      <button type="button" onClick={() => onPick(apt.id)} className="flex w-full items-center gap-3 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-left hover:border-indigo-300 hover:bg-indigo-50">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-bold text-slate-900">{apt.name}</span>
          <span className="block truncate text-xs text-slate-500">{detail}</span>
        </span>
        <span className="shrink-0 text-xs font-extrabold text-indigo-600">비교하기</span>
      </button>
    </li>
  );

  return (
    <div>
      <input
        type="search"
        value={text}
        onFocus={wantCatalog}
        onChange={(e) => { setText(e.target.value); wantCatalog(); }}
        placeholder="단지 이름으로 찾기"
        aria-label="비교할 단지 이름으로 찾기"
        className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-base outline-none focus:border-indigo-400 focus:bg-white sm:text-sm"
      />
      {query.length >= 2 ? (
        <ul className="mt-2 grid gap-1.5">
          {found.length ? found.map((apt) => row(apt, `${apt.region} ${apt.district}`)) : <li className="px-1 py-3 text-sm text-slate-500">{catalog ? "찾는 이름의 단지가 없어요." : "단지를 찾는 중…"}</li>}
        </ul>
      ) : base && (
        <>
          <p className="mt-3 mb-1.5 px-1 text-xs font-bold text-slate-500">가까운 단지</p>
          {near === null
            ? <p className="px-1 py-3 text-sm text-slate-400">가까운 단지를 찾는 중…</p>
            : near.length
              ? <ul className="grid gap-1.5">{near.map(({ apt, dist, price, pyeong }) => row(apt, `${dist < 1000 ? `${Math.round(dist / 10) * 10}m` : `${(dist / 1000).toFixed(1)}km`}${price ? ` · ${pyeong ? `${pyeong}평 ` : ""}매매 ${eok(price)}` : ""}`))}</ul>
              : <p className="px-1 py-3 text-sm text-slate-500">가까운 곳에 최근 거래된 단지가 없어요. 이름으로 찾아보세요.</p>}
        </>
      )}
      {children}
      <button type="button" onClick={() => setByRegion(true)} className="mt-2 w-full rounded-2xl bg-slate-100 py-2.5 text-sm font-bold text-slate-700">지역으로 선택하기</button>
      {byRegion && <RegionPicker base={base} exclude={exclude} onClose={() => setByRegion(false)} onPick={(id) => { setByRegion(false); onPick(id); }} />}
    </div>
  );
}
