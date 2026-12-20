"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { REDEVELOPMENT_DATA, REDEVELOPMENT_STAGES_ORDER, type RedevelopmentZone } from "@/lib/redevelopment";
import { distanceM, fieldChecklist, kakaoRouteLink, legEstimate, planRoute, stageProgress, stationText } from "@/lib/fieldBriefing";
import { canUse } from "@/lib/planAccess";
import { getStoredUser } from "@/lib/authStore";
import { useMembership } from "@/lib/membershipClient";
import { loadKakaoMap } from "@/lib/kakaoMapLoader";
import ProPaywallModal from "@/components/ProPaywallModal";

const usable = REDEVELOPMENT_DATA.filter((z) => Number.isFinite(z.lat) && Number.isFinite(z.lng) && z.lat && z.lng);

/** PRO: 추천 임장 루트 및 정비구역 분석 브리핑 */
export default function FieldBriefingPage() {
  useMembership();
  const [ids, setIds] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [paywall, setPaywall] = useState(false);
  const [ready, setReady] = useState(false);
  const [unlocked, setUnlocked] = useState(false);
  const mapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const fromUrl = (new URLSearchParams(window.location.search).get("ids") || "").split(",").filter((id) => usable.some((z) => z.id === id));
    const timer = window.setTimeout(() => { setIds(fromUrl.slice(0, 8)); setUnlocked(canUse("field_briefing", getStoredUser())); setReady(true); }, 0);
    const refresh = () => setUnlocked(canUse("field_briefing", getStoredUser()));
    window.addEventListener("chajwo-auth-change", refresh);
    return () => { window.clearTimeout(timer); window.removeEventListener("chajwo-auth-change", refresh); };
  }, []);
  useEffect(() => {
    if (!ready) return;
    const url = new URL(window.location.href);
    if (ids.length) url.searchParams.set("ids", ids.join(",")); else url.searchParams.delete("ids");
    window.history.replaceState(null, "", url);
  }, [ids, ready]);

  const route = useMemo(() => planRoute(ids.map((id) => usable.find((z) => z.id === id)!).filter(Boolean)), [ids]);
  const legs = route.slice(1).map((zone, i) => legEstimate(distanceM(route[i], zone)));
  const total = legs.reduce((sum, leg) => sum + leg.meters, 0);
  const options = query.trim().length >= 1 ? usable.filter((z) => !ids.includes(z.id) && `${z.name}${z.district}${z.region}`.replace(/\s/g, "").includes(query.replace(/\s/g, ""))).slice(0, 8) : [];
  const nearby = route.length ? usable.filter((z) => !ids.includes(z.id)).map((z) => ({ z, d: Math.min(...route.map((r) => distanceM(r, z))) })).filter((x) => x.d < 2500).sort((a, b) => a.d - b.d).slice(0, 4) : [];

  useEffect(() => {
    if (!unlocked || !route.length || !mapRef.current) return;
    let cancelled = false;
    loadKakaoMap().then(() => {
      // loadKakaoMap은 kakao.maps를 돌려준다. 이 코드는 kakao.maps.Map처럼 최상위 kakao를 쓰므로 window에서 꺼낸다.
      const kakao = window.kakao;
      if (cancelled || !mapRef.current) return;
      mapRef.current.innerHTML = "";
      const map = new kakao.maps.Map(mapRef.current, { center: new kakao.maps.LatLng(route[0].lat, route[0].lng), level: 6 });
      const bounds = new kakao.maps.LatLngBounds();
      const path = route.map((z) => new kakao.maps.LatLng(z.lat, z.lng));
      route.forEach((zone, i) => {
        bounds.extend(path[i]);
        if (zone.polygon?.length > 2) new kakao.maps.Polygon({ map, path: zone.polygon.map((p) => new kakao.maps.LatLng(p.lat, p.lng)), strokeWeight: 2, strokeColor: "#4f46e5", fillColor: "#6366f1", fillOpacity: 0.12 });
        const el = document.createElement("div");
        el.className = "rounded-full bg-indigo-600 px-2 py-1 text-xs font-black text-white shadow";
        el.textContent = `${i + 1}. ${zone.name}`;
        new kakao.maps.CustomOverlay({ map, position: path[i], content: el, yAnchor: 1.3 });
      });
      new kakao.maps.Polyline({ map, path, strokeWeight: 4, strokeColor: "#f59e0b", strokeOpacity: 0.9, strokeStyle: "shortdash" });
      if (route.length > 1) map.setBounds(bounds);
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [route, unlocked]);

  const add = (id: string) => { setIds((old) => (old.length >= 8 ? old : [...old, id])); setQuery(""); };
  const stops = route.map((z) => ({ name: z.name, lat: z.lat, lng: z.lng }));

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900 sm:px-8">
      <div className="mx-auto max-w-5xl space-y-5" data-pro-report-print-root="true">
        <div className="flex items-center justify-between print:hidden">
          <Link href="/redevelopment/recommend" className="text-sm text-slate-500">← 재개발 구역 추천</Link>
          {unlocked && route.length > 0 && <button type="button" onClick={() => window.print()} className="rounded-xl border bg-white px-4 py-2 text-sm font-bold">인쇄·PDF 저장</button>}
        </div>
        <header className="rounded-3xl bg-gradient-to-r from-indigo-700 to-violet-600 p-6 text-white sm:p-8">
          <p className="text-xs font-bold tracking-widest text-indigo-100">PRO FIELD BRIEFING</p>
          <h1 className="mt-1 text-2xl font-black sm:text-3xl">임장 루트 · 정비구역 브리핑</h1>
          <p className="mt-2 text-sm text-indigo-50">둘러볼 구역(최대 8곳)을 고르면 가까운 순서로 동선을 짜고, 구역마다 진행 단계·사업성·규제와 현장에서 확인할 항목을 정리합니다.</p>
        </header>

        {!ready ? null : !unlocked ? (
          <section className="rounded-3xl border bg-white p-6 text-center shadow-sm">
            <p className="text-lg font-black">PRO 회원 전용 기능입니다</p>
            <p className="mt-1 text-sm text-slate-500">결제가 확인된 PRO·중개사 회원은 바로 이용할 수 있습니다.</p>
            <button type="button" onClick={() => setPaywall(true)} className="mt-4 rounded-2xl bg-indigo-600 px-6 py-3 font-black text-white">PRO 안내 보기</button>
          </section>
        ) : (
          <>
            <section className="rounded-3xl border bg-white p-5 shadow-sm print:hidden">
              <div className="relative">
                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="구역 이름·지역 검색 (예: 장위, 성북구)" className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm" disabled={ids.length >= 8} />
                {options.length > 0 && (
                  <ul className="absolute z-10 mt-1 w-full overflow-hidden rounded-xl border bg-white shadow-lg">
                    {options.map((z) => <li key={z.id}><button type="button" onClick={() => add(z.id)} className="w-full px-4 py-2 text-left text-sm hover:bg-slate-50">{z.name} <span className="text-slate-400">· {z.district} · {z.status}</span></button></li>)}
                  </ul>
                )}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {ids.map((id) => { const z = usable.find((x) => x.id === id)!; return <span key={id} className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-3 py-1 text-xs font-bold text-indigo-700">{z.name}<button type="button" onClick={() => setIds(ids.filter((x) => x !== id))} aria-label={`${z.name} 빼기`}>✕</button></span>; })}
                {ids.length === 0 && <p className="text-sm text-slate-500">구역을 검색해 추가하거나, 추천 결과에서 &lsquo;임장 브리핑 만들기&rsquo;를 눌러 시작하세요.</p>}
              </div>
              {nearby.length > 0 && ids.length < 8 && (
                <p className="mt-3 text-xs text-slate-500">동선 근처 구역: {nearby.map(({ z, d }) => <button key={z.id} type="button" onClick={() => add(z.id)} className="mr-2 font-bold text-indigo-600 underline">{z.name}({(d / 1000).toFixed(1)}km)</button>)}</p>
              )}
            </section>

            {route.length > 0 && (
              <>
                <section className="rounded-3xl border bg-white p-5 shadow-sm">
                  <div className="flex flex-wrap items-end justify-between gap-2">
                    <div>
                      <h2 className="text-lg font-black">추천 동선 {route.length}곳</h2>
                      <p className="text-xs text-slate-500">총 직선거리 {(total / 1000).toFixed(1)}km · 이동 약 {legs.reduce((s, l) => s + (l.mode === "도보" ? l.walkMin : l.driveMin), 0)}분 + 구역당 관찰 40분 권장</p>
                    </div>
                    {route.length > 1 && (
                      <div className="flex gap-2 text-xs print:hidden">
                        <a href={kakaoRouteLink(stops, "car")} target="_blank" rel="noreferrer" className="rounded-lg bg-amber-400 px-3 py-1.5 font-bold">카카오맵 자동차 길찾기</a>
                        <a href={kakaoRouteLink(stops, "traffic")} target="_blank" rel="noreferrer" className="rounded-lg border px-3 py-1.5 font-bold">대중교통</a>
                      </div>
                    )}
                  </div>
                  <div ref={mapRef} className="mt-4 h-72 w-full rounded-2xl bg-slate-100 print:hidden" />
                  <ol className="mt-4 space-y-2 text-sm">
                    {route.map((z, i) => (
                      <li key={z.id}>
                        <p><strong>{i + 1}. {z.name}</strong> <span className="text-slate-500">{z.address || z.district}</span></p>
                        {legs[i] && <p className="ml-4 text-xs text-slate-400">↓ {(legs[i].meters / 1000).toFixed(1)}km · {legs[i].mode === "도보" ? `도보 약 ${legs[i].walkMin}분` : `차량 약 ${legs[i].driveMin}분 (도보 ${legs[i].walkMin}분)`} · <a href={`https://map.kakao.com/link/to/${encodeURIComponent(route[i + 1].name)},${route[i + 1].lat},${route[i + 1].lng}`} target="_blank" rel="noreferrer" className="underline print:hidden">이 구간 길찾기</a></p>}
                      </li>
                    ))}
                  </ol>
                  <p className="mt-3 text-[11px] text-slate-400">이동 시간은 직선거리에 도로 우회를 감안한 추정치입니다. 실제 경로는 카카오맵 길찾기로 확인하세요.</p>
                </section>

                {route.length > 1 && <Comparison zones={route} />}
                {route.map((zone, i) => <ZoneBrief key={zone.id} zone={zone} order={i + 1} />)}
              </>
            )}
          </>
        )}
      </div>
      <ProPaywallModal open={paywall} feature="임장 루트·구역 브리핑" trialAvailable={false} onClose={() => setPaywall(false)} />
    </main>
  );
}

function Comparison({ zones }: { zones: RedevelopmentZone[] }) {
  const rows: [string, (z: RedevelopmentZone) => string][] = [
    ["진행 단계", (z) => z.status],
    ["계획 세대수", (z) => (z.totalUnits ? `${z.totalUnits.toLocaleString()}` : "—")],
    ["일반분양 비율", (z) => (z.generalRatio ? `${z.generalRatio}%` : "—")],
    ["대지지분 평당가", (z) => (z.avgLandPricePerPyeongManwon ? `${z.avgLandPricePerPyeongManwon.toLocaleString()}만` : "—")],
    ["최소 투자금", (z) => z.minInvestmentDisplay || "—"],
    ["가까운 역", (z) => stationText(z) || "—"],
    ["시공사", (z) => z.builder || "미정"],
  ];
  return (
    <section className="overflow-x-auto rounded-3xl border bg-white p-5 shadow-sm">
      <h2 className="text-lg font-black">구역 비교</h2>
      <table className="mt-3 w-full min-w-[36rem] text-sm">
        <thead><tr className="text-left text-xs text-slate-500"><th className="py-1 pr-3">항목</th>{zones.map((z, i) => <th key={z.id} className="py-1 pr-3">{i + 1}. {z.name}</th>)}</tr></thead>
        <tbody>{rows.map(([label, get]) => <tr key={label} className="border-t"><td className="py-2 pr-3 text-xs text-slate-500">{label}</td>{zones.map((z) => <td key={z.id} className="py-2 pr-3 font-bold">{get(z)}</td>)}</tr>)}</tbody>
      </table>
    </section>
  );
}

function ZoneBrief({ zone, order }: { zone: RedevelopmentZone; order: number }) {
  const progress = stageProgress(zone.status);
  const checks = fieldChecklist(zone);
  const done = zone.stages?.filter((s) => s.isCompleted && s.date).slice(-3) || [];
  return (
    <section className="break-inside-avoid rounded-3xl border bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-xs font-bold text-indigo-600">{order}번째 방문 · {zone.type}</p>
          <h2 className="text-xl font-black">{zone.name}</h2>
          <p className="text-sm text-slate-500">{zone.address || `${zone.region} ${zone.district}`}</p>
        </div>
        <Link href={`/redevelopment?zone=${zone.id}`} className="text-xs font-bold text-blue-600 print:hidden">상세 분석 →</Link>
      </div>
      {progress.index >= 0 && (
        <div className="mt-4">
          <div className="flex gap-0.5">{REDEVELOPMENT_STAGES_ORDER.map((s, i) => <div key={s} title={s} className={`h-2 flex-1 rounded ${i <= progress.index ? "bg-indigo-500" : "bg-slate-200"}`} />)}</div>
          <p className="mt-1 text-xs text-slate-500">현재 <strong className="text-slate-800">{zone.status}</strong>{zone.statusDate ? ` (${zone.statusDate})` : ""} · {progress.index + 1}/{progress.total}단계{progress.next ? ` · 다음 ${progress.next}` : ""}</p>
          {done.length > 0 && <p className="text-xs text-slate-400">최근 이력: {done.map((s) => `${s.name} ${s.date}`).join(" → ")}</p>}
        </div>
      )}
      <div className="mt-4 grid gap-2 text-sm sm:grid-cols-4">
        {[["계획 세대", zone.totalUnits ? `${zone.totalUnits.toLocaleString()}세대` : "—"], ["조합원", zone.ownersCount ? `${zone.ownersCount.toLocaleString()}명` : "—"], ["최소 투자금", zone.minInvestmentDisplay || "—"], ["예상 프리미엄", zone.estimatedPremiumDisplay || "—"]].map(([k, v]) => (
          <div key={k} className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">{k}</p><p className="font-black">{v}</p></div>
        ))}
      </div>
      {zone.developmentConditions && <p className="mt-3 text-sm text-slate-700">{zone.developmentConditions}</p>}
      <h3 className="mt-4 font-black">현장 체크리스트</h3>
      <ul className="mt-2 space-y-2 text-sm">
        {checks.map((c) => (
          <li key={c.title} className="flex gap-2">
            <span className={`mt-0.5 h-4 w-4 shrink-0 rounded border ${c.level === "중요" ? "border-rose-400" : "border-slate-300"}`} />
            <span><strong className={c.level === "중요" ? "text-rose-600" : ""}>{c.title}</strong> — {c.detail}</span>
          </li>
        ))}
      </ul>
      {zone.unionOfficeAddress && <p className="mt-3 text-xs text-slate-500">조합(추진위) 사무실: {zone.unionOfficeAddress}{zone.unionPhone && !/000-0000/.test(zone.unionPhone) ? ` · ${zone.unionPhone}` : ""}</p>}
    </section>
  );
}
