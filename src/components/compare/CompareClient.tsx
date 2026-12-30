"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { fetchKaptDetails, withKaptBasics } from "@/lib/kaptDetailsClient";
import Link from "next/link";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { Apartment } from "@/lib/apartments";
import { loadApartmentTransactions } from "@/lib/apartmentTransactionsClient";
import { getStoredUser } from "@/lib/authStore";
import { areaChoices, bestIndex, eok, metricsFor, monthlySeries, summaryLines, type CompareInput } from "@/lib/compareAnalysis";
import { knownApartment, registerApartment, useApartments } from "@/lib/aptCatalog";
import { compareHref } from "@/lib/compareFlow";
import { canUse } from "@/lib/planAccess";
import { getCompareState, setCompareIds } from "@/lib/watchlistStore";
import { supplyPyeongFromArea } from "@/lib/representativePrice";
import { MAX_COMPARE_COUNT } from "@/types/watchlist";
import ComparePicker from "@/components/compare/ComparePicker";
import ProPaywallModal from "@/components/ProPaywallModal";

const COLORS = ["#4f46e5", "#e11d48", "#059669"];

type Place = { name: string; type?: string; distanceMeters: number };
type Infra = { subways?: Place[]; schools?: Place[] } | null;
type Resource = { input: CompareInput; infra: Infra; failed: boolean };

const sold = (rows: any[]) => rows.some((t) => !t.isCanceled && Number(t.dealAmount || 0) > 0);

async function loadResource(apt: Apartment): Promise<Resource> {
  const [live, history, infra] = await Promise.all([
    fetchKaptDetails(apt, AbortSignal.timeout?.(6000)).catch(() => null),
    loadApartmentTransactions(apt.id, { name: apt.name, region: apt.region, district: apt.district }).catch(() => null),
    apt.lat && apt.lng
      ? fetch(`/api/infra-summary?lat=${apt.lat}&lng=${apt.lng}`).then((r) => (r.ok ? r.json() : null)).catch(() => null)
      : null,
  ]);
  const trades = history?.trades || [], rights = history?.rights || [];
  // 입주 전·직후 새 아파트는 일반 매매 없이 입주권·분양권 거래만 있다
  const rightsOnly = !sold(trades) && sold(rights);
  return { input: { apt: withKaptBasics(apt, live), trades: rightsOnly ? rights : trades, rents: history?.rents || [], rightsOnly }, infra: infra && !infra.error ? infra : null, failed: !history };
}

function parkingRatio(apt: Apartment): number {
  const ratio = apt.parkingRatio || (apt.parking_total && apt.household_count ? apt.parking_total / apt.household_count : 0);
  return ratio >= 0.1 && ratio <= 5 ? ratio : 0;
}

const monthText = (date: string) => (date ? `${date.slice(2, 4)}.${date.slice(5, 7)} 거래` : "");
const distance = (m: number) => (m < 1000 ? `${m}m` : `${(m / 1000).toFixed(1)}km`);

export default function CompareClient({ initialApts }: { initialApts: Apartment[] }) {
  const [initialIds] = useState(() => { initialApts.forEach(registerApartment); return initialApts.map((a) => a.id); });
  const [ids, setIds] = useState(initialIds);
  const [ready, setReady] = useState(initialIds.length > 0);
  const [limit, setLimit] = useState(2);
  const [resources, setResources] = useState<Record<string, Resource>>({});
  const [attempt, setAttempt] = useState(0);
  const [choice, setChoice] = useState(0);
  const [adding, setAdding] = useState(false);
  const [paywall, setPaywall] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    // 주소에 단지가 없으면 이 브라우저에 담아 둔 단지로 시작한다
    if (!initialIds.length) setIds(getCompareState().selectedIds);
    setReady(true);
    const sync = () => setLimit(canUse("compare_3", getStoredUser()) ? MAX_COMPARE_COUNT : 2);
    sync();
    window.addEventListener("chajwo-auth-change", sync);
    window.addEventListener("storage", sync);
    return () => { window.removeEventListener("chajwo-auth-change", sync); window.removeEventListener("storage", sync); };
  }, [initialIds]);

  const shownKey = ids.slice(0, limit).join(",");
  const { apts: catalog, ready: found } = useApartments(shownKey ? shownKey.split(",") : []);

  useEffect(() => {
    let alive = true;
    for (const apt of catalog) {
      void loadResource(apt).then((resource) => { if (alive) setResources((prev) => ({ ...prev, [apt.id]: resource })); });
    }
    return () => { alive = false; };
  }, [catalog, attempt]);

  const apts = useMemo(() => catalog.map(a => resources[a.id]?.input.apt ?? a), [catalog, resources]);

  const change = useCallback((next: string[]) => {
    setIds(next);
    setChoice(0);
    setAdding(false);
    setCompareIds(next);
    window.history.replaceState(null, "", next.length ? compareHref(next) : "/compare");
  }, []);

  const loaded = apts.length > 1 && apts.every((a) => resources[a.id]);
  const failed = apts.some((a) => resources[a.id]?.failed);
  const result = useMemo(() => {
    if (!loaded) return null;
    const list = apts.map((a) => resources[a.id]);
    const inputs = list.map((r) => r.input);
    const choices = areaChoices(inputs);
    const active = choices[Math.min(choice, choices.length - 1)];
    const metrics = inputs.map((input, i) => metricsFor(input, active.areas[i]));
    const stations = list.map((r) => r.infra?.subways?.[0]);
    const schools = list.map((r) => r.infra?.schools?.find((s) => s.type === "초등학교" || s.name.includes("초등학교")));
    return {
      inputs, choices, active, metrics, stations, schools,
      chart: monthlySeries(inputs, active.areas),
      lines: summaryLines(apts.map((a) => a.name), metrics, active.same, apts.map((a, i) => ({ stationMeters: stations[i]?.distanceMeters, builtYear: a.built_year }))),
    };
  }, [loaded, apts, resources, choice]);

  const share = async () => {
    const url = `${window.location.origin}${compareHref(apts.map((a) => a.id))}`;
    const title = `${apts.map((a) => a.name).join(" vs ")} 비교`;
    try {
      if (navigator.share) await navigator.share({ title, url });
      else { await navigator.clipboard.writeText(url); setNotice("링크를 복사했어요"); }
    } catch (error) {
      if ((error as Error)?.name !== "AbortError") setNotice("공유하지 못했어요. 주소창의 주소를 복사해 주세요");
    }
  };

  const columns = { gridTemplateColumns: `4.25rem repeat(${apts.length}, minmax(0, 1fr))` };
  const row = (label: string, cells: Array<{ main: string; sub?: string }>, best = -1) => (
    <div className="grid items-center gap-2 border-t border-slate-100 py-3" style={columns}>
      <div className="text-xs font-semibold text-slate-500">{label}</div>
      {cells.map((cell, i) => (
        <div key={apts[i].id} className="min-w-0 text-center">
          <div className={`break-keep text-sm font-extrabold ${i === best ? "text-indigo-600" : "text-slate-800"}`}>{cell.main}</div>
          {cell.sub && <div className="mt-0.5 whitespace-pre-line break-keep text-[11px] text-slate-500">{cell.sub}</div>}
        </div>
      ))}
    </div>
  );

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-5 sm:py-8">
      <div className="flex items-center justify-between gap-3">
        <div>
          <Link href="/" className="text-xs font-bold text-slate-500 hover:text-indigo-600">← 지도로 돌아가기</Link>
          <h1 className="mt-1 text-xl font-black text-slate-900 sm:text-2xl">아파트 비교</h1>
        </div>
        {apts.length > 1 && <button type="button" onClick={share} className="shrink-0 rounded-full bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white">공유하기</button>}
      </div>
      <p role="status" className="text-right text-xs font-semibold text-indigo-600">{notice}</p>

      {!ready || !found ? null : apts.length < 2 ? (
        <section className="mt-3 rounded-3xl border border-slate-200 bg-white p-5">
          {apts[0] ? (
            <div className="mb-4 flex items-center justify-between gap-2 rounded-2xl bg-indigo-50 px-4 py-3">
              <span className="min-w-0"><b className="block truncate text-sm text-indigo-950">{apts[0].name}</b><span className="block truncate text-xs text-slate-500">{apts[0].region} {apts[0].district}</span></span>
              <button type="button" onClick={() => change([])} aria-label={`${apts[0].name} 빼기`} className="p-1 text-lg leading-none text-slate-400">×</button>
            </div>
          ) : null}
          <h2 className="mb-3 text-base font-extrabold text-slate-900">{apts[0] ? "비교할 단지를 하나 더 고르세요" : "먼저 비교할 단지를 찾으세요"}</h2>
          <ComparePicker key={ids.join()} base={apts[0]} exclude={ids} onPick={(id) => change([...apts.map((a) => a.id), id])} />
        </section>
      ) : (
        <>
          <section className="mt-2 rounded-3xl border border-slate-200 bg-white p-4 sm:p-6">
            {result && !failed && (
              <>
                {result.active.same ? (
                  <div className="mb-3 flex flex-wrap items-center gap-1.5">
                    <span className="mr-1 text-xs font-bold text-slate-500">같은 평형</span>
                    {result.choices.map((c, i) => (
                      <button key={c.areas.join()} type="button" aria-pressed={c === result.active} onClick={() => setChoice(i)} className={`rounded-full border px-3 py-1.5 text-xs font-bold ${c === result.active ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-200 text-slate-600"}`}>
                        {Math.floor(c.areas[0])}㎡ (약 {supplyPyeongFromArea(c.areas[0])}평)
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="mb-3 rounded-2xl bg-amber-50 px-4 py-3 text-xs font-semibold leading-relaxed text-amber-900">고른 단지에 함께 거래된 같은 평형이 없어, 가장 많이 거래된 평형끼리 보여 드려요. 매매가보다 평당 가격으로 비교하세요.</p>
                )}
                {result.lines.length > 0 && (
                  <ul className="mb-4 grid gap-1 rounded-2xl bg-indigo-50 px-4 py-3">
                    {result.lines.map((line) => <li key={line} className="break-keep text-sm font-bold leading-relaxed text-indigo-950">{line}</li>)}
                  </ul>
                )}
              </>
            )}

            <div className="grid items-start gap-2 pb-3" style={columns}>
              <span />
              {apts.map((apt, i) => (
                <div key={apt.id} className="relative min-w-0 rounded-2xl bg-slate-50 px-2 pb-2.5 pt-5 text-center">
                  <button type="button" onClick={() => change(ids.filter((id) => knownApartment(id)?.id !== apt.id))} aria-label={`${apt.name} 빼기`} className="absolute right-1 top-0.5 p-1 text-base leading-none text-slate-400">×</button>
                  <Link href={`/apt/${encodeURIComponent(apt.id)}`} className="line-clamp-2 break-keep text-sm font-extrabold leading-snug hover:underline" style={{ color: COLORS[i] }}>{apt.name}</Link>
                  <div className="mt-0.5 truncate text-[11px] text-slate-500">{apt.district}</div>
                </div>
              ))}
            </div>

            {!result ? (
              <p className="border-t border-slate-100 py-12 text-center text-sm text-slate-400">실거래를 불러오는 중…</p>
            ) : failed ? (
              <div className="border-t border-slate-100 py-10 text-center">
                <p className="text-sm text-slate-500">실거래를 불러오지 못했어요.</p>
                <button type="button" onClick={() => { setResources({}); setAttempt((n) => n + 1); }} className="mt-3 rounded-full border border-slate-300 px-4 py-2 text-sm font-bold text-slate-700">다시 시도</button>
              </div>
            ) : (
              <>
                {/* 선 색은 바로 위 단지 이름 색과 같아 범례를 따로 두지 않는다 */}
                {result.metrics.some((m) => m.sale > 0) && (
                  <div className="border-t border-slate-100 py-4">
                    <h2 className="text-sm font-extrabold text-slate-900">최근 5년 매매가</h2>
                    <p className="mb-2 mt-0.5 text-xs text-slate-500">{result.active.same ? "같은 평형" : "단지별 대표 평형"} 월평균 · 점은 거래월, 빈 달은 직전 가격으로 표시해요. 첫 거래 전은 첫 가격으로 표시해요.</p>
                    <div className="h-60 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={result.chart} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                          <XAxis dataKey="month" tick={{ fontSize: 11, fill: "#64748b" }} tickLine={false} axisLine={false} minTickGap={32} />
                          <YAxis domain={[(min: number) => Math.max(0, Math.floor((min * 0.92) / 5000) * 5000), (max: number) => Math.ceil((max * 1.05) / 5000) * 5000]} tickFormatter={(v: number) => `${(v / 10000).toFixed(1)}억`} tick={{ fontSize: 11, fill: "#64748b" }} tickLine={false} axisLine={false} width={46} />
                          <Tooltip formatter={(v, _name, item) => {
                            const source = item.payload?.["source:" + String(item.dataKey)];
                            return eok(Number(v)) + (source ? ` (${source} 기준)` : "");
                          }} />
                          {apts.map((apt, i) => <Line key={apt.id} type="linear" connectNulls dataKey={apt.id} name={apt.name} stroke={COLORS[i]} strokeWidth={2} dot={({ cx, cy, payload, index }) =>
                            <circle key={index} cx={cx} cy={cy} r={payload["source:" + apt.id] ? 0 : 2} fill="white" stroke={COLORS[i]} strokeWidth={1.5} />
                          } isAnimationActive={false} />)}
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}
                {!result.active.same && row("평형", result.metrics.map((m) => ({ main: m.area ? `${Math.floor(m.area)}㎡` : "-", sub: m.pyeong ? `약 ${m.pyeong}평` : undefined })))}
                {row("매매", result.metrics.map((m, i) => ({ main: m.sale ? eok(m.sale) : "거래 없음", sub: m.sale ? `${monthText(m.saleDate)}${result.inputs[i].rightsOnly ? " · 분양·입주권" : ""}` : undefined })), result.active.same ? bestIndex(result.metrics.map((m) => m.sale), "low") : -1)}
                {row("평당 가격", result.metrics.map((m) => ({ main: m.perPyeong ? `${m.perPyeong.toLocaleString()}만원` : "-" })), bestIndex(result.metrics.map((m) => m.perPyeong), "low"))}
                {row("전세", result.metrics.map((m) => ({ main: m.jeonse ? eok(m.jeonse) : "거래 없음", sub: m.jeonse ? `${monthText(m.jeonseDate)}${m.jeonseRatio ? `\n전세가율 ${m.jeonseRatio}%` : ""}` : undefined })))}
                {row("가까운 역", result.stations.map((s) => ({ main: s ? distance(s.distanceMeters) : "정보 없음", sub: s?.name })), bestIndex(result.stations.map((s) => s?.distanceMeters), "low"))}
                {row("초등학교", result.schools.map((s) => ({ main: s ? distance(s.distanceMeters) : "정보 없음", sub: s?.name })), bestIndex(result.schools.map((s) => s?.distanceMeters), "low"))}
                {row("준공", apts.map((a) => ({ main: a.approval_date || (a.built_year ? `${a.built_year}년` : "미확인") })), bestIndex(apts.map((a) => a.built_year), "high"))}
                {row("세대수", apts.map((a) => ({ main: a.household_count ? `${a.household_count.toLocaleString("ko-KR")}세대` : "미확인", sub: a.dong_count ? `총 ${a.dong_count}동` : undefined })), bestIndex(apts.map((a) => a.household_count), "high"))}
                {apts.some(parkingRatio) && row("세대당 주차", apts.map((a) => ({ main: parkingRatio(a) ? `${parkingRatio(a).toFixed(1)}대` : "-" })), bestIndex(apts.map((a) => Number(parkingRatio(a).toFixed(1))), "high"))}
              </>
            )}
          </section>

          {adding ? (
            <section className="mt-4 rounded-3xl border border-slate-200 bg-white p-5">
              <h2 className="mb-3 text-base font-extrabold text-slate-900">추가할 단지를 고르세요</h2>
              <ComparePicker base={apts[0]} exclude={ids} onPick={(id) => change([...apts.map((a) => a.id), id])} />
            </section>
          ) : apts.length < MAX_COMPARE_COUNT && (
            <button type="button" onClick={() => (apts.length < limit ? setAdding(true) : setPaywall(true))} className="mt-4 w-full rounded-2xl border border-slate-300 bg-white py-3 text-sm font-bold text-slate-700">+ 단지 하나 더 비교하기</button>
          )}
          {ids.length > limit && <p className="mt-2 text-center text-xs text-slate-500">3곳을 담은 비교예요. 세 번째 단지는 PRO에서 볼 수 있어요.</p>}
          <p className="mt-4 text-xs leading-relaxed text-slate-500">매매·전세는 국토교통부 실거래 신고 기준이며, 1층을 뺀 최근 거래부터 1개월 평균입니다. 역과 초등학교는 직선거리이고, 초등학교는 실제 배정 학교와 다를 수 있어요.</p>
        </>
      )}
      <ProPaywallModal open={paywall} feature="3개 단지 비교" trialAvailable={false} onClose={() => setPaywall(false)} />
    </div>
  );
}
