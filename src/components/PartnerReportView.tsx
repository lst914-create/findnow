"use client";

import { useEffect, useMemo, useState } from "react";
import type { WeeklyReport } from "@/lib/partnerWeeklyReport";
import { SIDO_LIST, SIGUNGU_MAP } from "@/lib/regionData";

/* 범주 색은 고정 순서: 매매(파랑) · 전세(주황) · 월세(청록) */
const SERIES = [
  { key: "sale", label: "매매", color: "#257de0" },
  { key: "jeonse", label: "전세", color: "#f47230" },
  { key: "wolse", label: "월세", color: "#00b894" },
] as const;
const won = (manwon: number) => (manwon >= 10000 ? `${Math.floor(manwon / 10000)}억${manwon % 10000 ? ` ${(manwon % 10000).toLocaleString()}` : ""}` : `${manwon.toLocaleString()}만`);
const pctText = (v: number | null) => (v === null ? "—" : `${v > 0 ? "▲" : v < 0 ? "▼" : ""}${Math.abs(v)}%`);
const pctTone = (v: number | null) => (v === null || v === 0 ? "text-slate-500" : v > 0 ? "text-rose-600" : "text-blue-600");
const md = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;
const plain = (v: string) => v.replace(/\s+/g, "");

/* ───────────── 지역 선택: 시·도 / 시·군·구 / 읍·면·동 ───────────── */
function matchSigungu(sido: string, rest: string) {
  const list = SIGUNGU_MAP[sido] || [];
  const a = plain(rest), b = a.replace(/^(.+?)시(.+(구))$/, "$1$2");
  return list.find((n) => plain(n) === a || plain(n) === b) || "";
}
export type RegionPick = { sido: string; sigungu: string; dong: string };
export const pickFromRegion = (region: string, dong: string | null): RegionPick => {
  const [sido = "", ...rest] = region.split(/\s+/);
  const ok = SIDO_LIST.some((s) => s.code === sido);
  return { sido: ok ? sido : "", sigungu: ok ? matchSigungu(sido, rest.filter((w) => !/(동|읍|면|가|리)$/.test(w) || /(구|군|시)$/.test(w)).join("")) : "", dong: dong || "" };
};
// 동 값은 접미사를 뗀 키(다산, 덕소)라 "동"을 붙여 보내도 서버가 다시 떼어 맞춘다
export const regionQuery = (p: RegionPick) => [p.sido, p.sigungu, p.dong ? `${p.dong}동` : ""].filter(Boolean).join(" ");

export function ReportRegionPicker({ value, onChange }: { value: RegionPick; onChange: (v: RegionPick) => void }) {
  const [dongs, setDongs] = useState<{ key: string; name: string; complexes: number }[]>([]);
  const sigungus = value.sido ? SIGUNGU_MAP[value.sido] || [] : [];
  useEffect(() => {
    if (!value.sido || !value.sigungu) return;
    const abort = new AbortController();
    fetch(`/api/apartment/dongs?region=${encodeURIComponent(`${value.sido} ${value.sigungu}`)}`, { signal: abort.signal })
      .then((r) => r.json()).then((d) => setDongs(d.dongs || [])).catch(() => undefined);
    return () => abort.abort();
  }, [value.sido, value.sigungu]);
  const field = "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold disabled:bg-slate-50 disabled:text-slate-400";
  return (
    <div className="grid grid-cols-3 gap-2">
      <select aria-label="시·도" value={value.sido} onChange={(e) => onChange({ sido: e.target.value, sigungu: "", dong: "" })} className={field}>
        <option value="">시·도</option>
        {SIDO_LIST.filter((s) => s.code !== "전체").map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
      </select>
      <select aria-label="시·군·구" value={value.sigungu} disabled={!value.sido} onChange={(e) => { setDongs([]); onChange({ ...value, sigungu: e.target.value, dong: "" }); }} className={field}>
        <option value="">시·군·구</option>
        {sigungus.map((n) => <option key={n} value={n}>{n}</option>)}
      </select>
      <select aria-label="읍·면·동" value={value.dong} disabled={!value.sigungu} onChange={(e) => onChange({ ...value, dong: e.target.value })} className={field}>
        <option value="">{value.sigungu ? `${value.sigungu} 전체` : "읍·면·동"}</option>
        {value.sigungu && dongs.map((d) => <option key={d.key} value={d.key}>{d.name} · 단지 {d.complexes}</option>)}
      </select>
    </div>
  );
}

/* ───────────── 차트 ───────────── */
function Legend({ items }: { items: { label: string; color: string; value?: string }[] }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
      {items.map((i) => <span key={i.label} className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: i.color }} />{i.label}{i.value ? <strong className="text-slate-900">{i.value}</strong> : null}</span>)}
    </div>
  );
}

/** 최근 60일 일자별 계약 건수 (매매·전세·월세 누적 막대) */
function DailyChart({ daily }: { daily: WeeklyReport["daily"] }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 720, H = 200, L = 30, R = 8, T = 10, B = 24;
  const max = Math.max(1, ...daily.map((d) => d.sale + d.jeonse + d.wolse));
  const raw = max / 4, mag = 10 ** Math.floor(Math.log10(raw || 1));
  const step = Math.max(1, [1, 2, 5, 10].map((m) => m * mag).find((v) => v >= raw) || mag * 10);
  const top = Math.ceil(max / step) * step;
  const ticks = Array.from({ length: top / step + 1 }, (_, k) => k * step);
  const bw = (W - L - R) / daily.length;
  const y = (v: number) => T + (H - T - B) * (1 - v / top);
  const sum = (k: "sale" | "jeonse" | "wolse") => daily.reduce((s, d) => s + d[k], 0);
  const h = hover !== null ? daily[hover] : null;
  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div><h4 className="font-black text-slate-900">일자별 계약 건수</h4><p className="text-xs text-slate-500">최근 60일 · 계약일 기준</p></div>
        <Legend items={SERIES.map((s) => ({ label: s.label, color: s.color, value: `${sum(s.key)}건` }))} />
      </div>
      <div className="relative mt-3">
        <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="최근 60일 일자별 매매·전세·월세 계약 건수" onMouseLeave={() => setHover(null)}>
          {ticks.map((t) => <g key={t}><line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="#e5e7eb" strokeWidth={1} /><text x={L - 6} y={y(t) + 3} textAnchor="end" fontSize={10} fill="#666">{t}</text></g>)}
          {daily.map((d, i) => {
            let acc = 0;
            const x = L + i * bw + 1, w = Math.max(1, bw - 2);
            return (
              <g key={d.date} opacity={hover === null || hover === i ? 1 : 0.45}>
                {SERIES.map((s) => {
                  const v = d[s.key]; if (!v) return null;
                  const bottom = acc === 0; const y0 = y(acc), y1 = y(acc + v); acc += v;
                  // 쌓인 조각 사이 2px 틈, 맨 아래 조각은 기준선에 붙인다
                  return <rect key={s.key} x={x} y={y1} width={w} height={Math.max(1, y0 - y1 - (bottom ? 0 : 2))} rx={acc === d.sale + d.jeonse + d.wolse ? 2 : 0} fill={s.color} />;
                })}
                <rect x={L + i * bw} y={T} width={bw} height={H - T - B} fill="transparent" onMouseEnter={() => setHover(i)} />
                {i % 10 === 0 && <text x={x + w / 2} y={H - 8} textAnchor="middle" fontSize={10} fill="#666">{md(d.date)}</text>}
              </g>
            );
          })}
        </svg>
        {h && hover !== null && (
          <div className="pointer-events-none absolute top-0 z-10 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg" style={{ left: `${Math.min(80, Math.max(0, ((L + hover * bw) / W) * 100 - 8))}%` }}>
            <p className="font-black text-slate-900">{h.date}</p>
            {SERIES.map((s) => <p key={s.key} className="flex items-center gap-1.5 text-slate-600"><span className="h-2 w-2 rounded-sm" style={{ background: s.color }} />{s.label} <strong className="text-slate-900">{h[s.key]}건</strong></p>)}
          </div>
        )}
      </div>
      <p className="mt-1 text-[11px] text-slate-400">실거래는 계약 후 30일 안에 신고되므로 최근 2~4주 막대는 앞으로 더 올라갑니다.</p>
    </div>
  );
}

/** 최근 26주 평균 평당가 추이 (매매·전세, 같은 단위라 한 축) */
function PriceTrendChart({ weekly }: { weekly: WeeklyReport["weekly"] }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 720, H = 210, L = 44, R = 70, T = 12, B = 24;
  const lines = [
    { key: "sale_pyeong" as const, label: "매매 평당가", color: SERIES[0].color },
    { key: "jeonse_pyeong" as const, label: "전세 평당가", color: SERIES[1].color },
  ];
  const values = weekly.flatMap((w) => lines.map((l) => w[l.key])).filter((v): v is number => v !== null);
  if (!values.length) return <p className="text-sm text-slate-500">최근 26주 평당가를 계산할 거래가 없습니다.</p>;
  const lo = Math.floor((Math.min(...values) * 0.92) / 100) * 100, hi = Math.ceil((Math.max(...values) * 1.05) / 100) * 100;
  const x = (i: number) => L + ((W - L - R) * i) / (weekly.length - 1);
  const y = (v: number) => T + (H - T - B) * (1 - (v - lo) / (hi - lo || 1));
  const ticks = [0, 1, 2, 3].map((k) => Math.round(lo + ((hi - lo) * k) / 3));
  const path = (key: "sale_pyeong" | "jeonse_pyeong") => {
    let d = ""; let pen = false;
    weekly.forEach((w, i) => { const v = w[key]; if (v === null) { pen = false; return; } d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`; pen = true; });
    return d;
  };
  const lastOf = (key: "sale_pyeong" | "jeonse_pyeong") => { for (let i = weekly.length - 1; i >= 0; i--) if (weekly[i][key] !== null) return { i, v: weekly[i][key] as number }; return null; };
  const ends = lines.map((l) => ({ ...l, end: lastOf(l.key) }));
  // 끝 라벨이 겹치지 않게 최소 14px 띄운다
  const labelY = ends.map((e) => (e.end ? y(e.end.v) : 0));
  if (ends[0].end && ends[1].end && Math.abs(labelY[0] - labelY[1]) < 14) { const mid = (labelY[0] + labelY[1]) / 2; const up = labelY[0] <= labelY[1] ? 0 : 1; labelY[up] = mid - 7; labelY[1 - up] = mid + 7; }
  const h = hover !== null ? weekly[hover] : null;
  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div><h4 className="font-black text-slate-900">평균 평당가 추이</h4><p className="text-xs text-slate-500">최근 26주 · 주 단위 평균 (만원/3.3㎡, 전용면적 기준)</p></div>
        <Legend items={lines.map((l) => ({ label: l.label, color: l.color }))} />
      </div>
      <div className="relative mt-3">
        <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="최근 26주 매매·전세 평균 평당가 추이" onMouseLeave={() => setHover(null)}
          onMouseMove={(e) => { const box = e.currentTarget.getBoundingClientRect(); const px = ((e.clientX - box.left) / box.width) * W; setHover(Math.max(0, Math.min(weekly.length - 1, Math.round(((px - L) / (W - L - R)) * (weekly.length - 1))))); }}>
          {ticks.map((t) => <g key={t}><line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="#e5e7eb" /><text x={L - 6} y={y(t) + 3} textAnchor="end" fontSize={10} fill="#666">{t.toLocaleString()}</text></g>)}
          {weekly.map((w, i) => (i % 5 === 0 || i === weekly.length - 1) && <text key={w.from} x={x(i)} y={H - 8} textAnchor="middle" fontSize={10} fill="#666">{md(w.from)}</text>)}
          {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} stroke="#94a3b8" strokeDasharray="3 3" />}
          {ends.map((l, k) => (
            <g key={l.key}>
              <path d={path(l.key)} fill="none" stroke={l.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
              {hover !== null && weekly[hover][l.key] !== null && <circle cx={x(hover)} cy={y(weekly[hover][l.key] as number)} r={4.5} fill={l.color} stroke="#fff" strokeWidth={2} />}
              {l.end && <><circle cx={x(l.end.i)} cy={y(l.end.v)} r={4} fill={l.color} stroke="#fff" strokeWidth={2} /><text x={W - R + 6} y={labelY[k] + 4} fontSize={11} fontWeight={700} fill="#191919">{l.end.v.toLocaleString()}만</text></>}
            </g>
          ))}
        </svg>
        {h && hover !== null && (
          <div className="pointer-events-none absolute top-0 z-10 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg" style={{ left: `${Math.min(70, Math.max(0, (x(hover) / W) * 100 - 10))}%` }}>
            <p className="font-black text-slate-900">{h.from} 주</p>
            {lines.map((l) => <p key={l.key} className="flex items-center gap-1.5 text-slate-600"><span className="h-2 w-2 rounded-full" style={{ background: l.color }} />{l.label} <strong className="text-slate-900">{h[l.key] !== null ? `${(h[l.key] as number).toLocaleString()}만` : "거래 없음"}</strong></p>)}
            <p className="mt-0.5 text-slate-400">매매 {h.sale} · 전세 {h.jeonse} · 월세 {h.wolse}건</p>
          </div>
        )}
      </div>
    </div>
  );
}

/* ───────────── 리포트 본문 ───────────── */
function Kpi({ label, value, sub, tone, accent }: { label: string; value: string; sub?: React.ReactNode; tone?: string; accent: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <p className="flex items-center gap-1.5 text-xs font-bold text-slate-500"><span className="h-2 w-2 rounded-full" style={{ background: accent }} />{label}</p>
      <p className="mt-1.5 text-2xl font-black tracking-tight text-slate-900">{value}</p>
      {sub && <p className={`mt-0.5 text-xs font-semibold ${tone || "text-slate-500"}`}>{sub}</p>}
    </div>
  );
}

export function ReportBody({ report }: { report: WeeklyReport }) {
  const [now30, prev30] = [report.windows[0], report.windows[1]];
  const [showTable, setShowTable] = useState(false);
  const busiest = useMemo(() => [...report.daily].sort((a, b) => (b.sale + b.jeonse + b.wolse) - (a.sale + a.jeonse + a.wolse))[0], [report.daily]);
  const card = "rounded-3xl border border-slate-200 bg-white p-5 shadow-sm";
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-xs font-black tracking-wide text-blue-600">WEEKLY MARKET REPORT · {report.week}</p>
          <h3 className="break-keep text-xl font-black text-slate-900 sm:text-2xl">{report.region} 실거래</h3>
          <p className="text-xs text-slate-500">아파트 {report.complexes.toLocaleString()}개 단지 · {new Date(report.generated_at).toLocaleString("ko-KR")} 집계 · 국토교통부 실거래 신고 기준</p>
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        <Kpi accent={SERIES[0].color} label="매매 거래 (30일)" value={`${now30.trades}건`} sub={<>직전 30일 {prev30.trades}건 · {pctText(report.change.trades_pct)}</>} tone={pctTone(report.change.trades_pct)} />
        <Kpi accent={SERIES[0].color} label="매매 평균 평당가" value={now30.avg_pyeong_price ? `${won(now30.avg_pyeong_price)}원` : "—"} sub={<>직전 대비 {pctText(report.change.pyeong_price_pct)}</>} tone={pctTone(report.change.pyeong_price_pct)} />
        <Kpi accent={SERIES[1].color} label="전세 거래 (30일)" value={`${now30.jeonse}건`} sub={<>평당 {now30.avg_jeonse_pyeong ? `${won(now30.avg_jeonse_pyeong)}원` : "—"} · {pctText(report.change.jeonse_pct)}</>} tone={pctTone(report.change.jeonse_pct)} />
        <Kpi accent={SERIES[2].color} label="월세 거래 (30일)" value={`${now30.wolse}건`} sub={<>평균 {now30.avg_wolse_deposit !== null ? won(now30.avg_wolse_deposit) : "—"} / {now30.avg_wolse_rent ?? "—"}만 · {pctText(report.change.wolse_pct)}</>} tone={pctTone(report.change.wolse_pct)} />
        <Kpi accent="#64748b" label="전세가율 (90일)" value={report.jeonse_ratio !== null ? `${report.jeonse_ratio}%` : "—"} sub="전세 평당가 ÷ 매매 평당가" />
      </div>

      <div className={card}><DailyChart daily={report.daily} />
        {busiest && busiest.sale + busiest.jeonse + busiest.wolse > 0 && <p className="mt-2 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">가장 거래가 많았던 날은 <strong className="text-slate-900">{busiest.date}</strong> ({busiest.sale + busiest.jeonse + busiest.wolse}건: 매매 {busiest.sale} · 전세 {busiest.jeonse} · 월세 {busiest.wolse})입니다.</p>}
      </div>
      <div className={card}><PriceTrendChart weekly={report.weekly} /></div>

      <div className={card}>
        <div className="flex items-center justify-between"><h4 className="font-black text-slate-900">기간별 비교</h4><button type="button" onClick={() => setShowTable(!showTable)} className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-bold text-slate-600 transition active:scale-95 print:hidden">{showTable ? "주별 표 닫기" : "주별 표로 보기"}</button></div>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead><tr className="border-b text-left text-xs text-slate-500"><th className="py-2">기간</th><th>매매</th><th>매매 평당가</th><th>전세</th><th>전세 평당가</th><th>월세</th><th>월세 평균(보증금/월)</th></tr></thead>
            <tbody>{report.windows.map((w) => (
              <tr key={w.label} className="border-b last:border-0"><td className="py-2 font-bold">{w.label}<span className="block text-[11px] font-normal text-slate-400">{md(w.from)}~{md(w.to)}</span></td><td>{w.trades}건</td><td>{w.avg_pyeong_price ? won(w.avg_pyeong_price) : "—"}</td><td>{w.jeonse}건</td><td>{w.avg_jeonse_pyeong ? won(w.avg_jeonse_pyeong) : "—"}</td><td>{w.wolse}건</td><td>{w.avg_wolse_deposit !== null ? `${won(w.avg_wolse_deposit)} / ${w.avg_wolse_rent}만` : "—"}</td></tr>
            ))}</tbody>
          </table>
          {showTable && (
            <table className="mt-4 w-full min-w-[560px] text-xs">
              <thead><tr className="border-b text-left text-slate-500"><th className="py-1.5">주 시작일</th><th>매매</th><th>전세</th><th>월세</th><th>매매 평당가</th><th>전세 평당가</th></tr></thead>
              <tbody>{[...report.weekly].reverse().map((w) => <tr key={w.from} className="border-b last:border-0"><td className="py-1.5">{w.from}</td><td>{w.sale}</td><td>{w.jeonse}</td><td>{w.wolse}</td><td>{w.sale_pyeong?.toLocaleString() ?? "—"}</td><td>{w.jeonse_pyeong?.toLocaleString() ?? "—"}</td></tr>)}</tbody>
            </table>
          )}
        </div>
      </div>

      {report.records.length > 0 && (
        <div className="rounded-3xl border border-rose-200 bg-rose-50/60 p-5">
          <h4 className="font-black text-rose-700">🔺 최근 30일 신고가 {report.records.length}건</h4>
          <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">{report.records.map((r, i) => <li key={i} className="rounded-xl bg-white px-3 py-2 text-sm"><strong>{r.name}</strong> {Math.round(r.area_sqm)}㎡<span className="block text-xs text-slate-500">{r.date} · <strong className="text-rose-600">{won(r.price)}원</strong> (이전 최고 {won(r.prev_max)}원)</span></li>)}</ul>
        </div>
      )}

      <div className="grid gap-3 lg:grid-cols-3">
        <DealList title="매매 고가 거래" color={SERIES[0].color} empty="최근 30일 매매가 없습니다." rows={report.top_deals.map((d) => ({ name: d.name, meta: `${md(d.date)} · ${Math.round(d.area_sqm)}㎡${d.floor !== null ? ` ${d.floor}층` : ""}`, value: `${won(d.price)}원${d.record ? " 🔺" : ""}` }))} />
        <DealList title="전세 보증금 상위" color={SERIES[1].color} empty="최근 30일 전세가 없습니다." rows={(report.top_jeonse || []).map((d) => ({ name: d.name, meta: `${md(d.date)} · ${Math.round(d.area_sqm)}㎡${d.floor !== null ? ` ${d.floor}층` : ""}`, value: `${won(d.deposit)}원` }))} />
        <DealList title="월세 상위" color={SERIES[2].color} empty="최근 30일 월세가 없습니다." rows={(report.top_wolse || []).map((d) => ({ name: d.name, meta: `${md(d.date)} · ${Math.round(d.area_sqm)}㎡${d.floor !== null ? ` ${d.floor}층` : ""}`, value: `${won(d.deposit)} / ${d.rent}만` }))} />
      </div>

      <div className={card}>
        <div className="flex flex-wrap items-end justify-between gap-2"><h4 className="font-black text-slate-900">거래 많은 단지 (최근 30일)</h4><Legend items={SERIES.map((s) => ({ label: s.label, color: s.color }))} /></div>
        <ul className="mt-3 space-y-2">{report.active.map((a) => {
          const total = a.trades + a.jeonse + a.wolse; const max = Math.max(1, ...report.active.map((x) => x.trades + x.jeonse + x.wolse));
          return (
            <li key={a.name} className="grid grid-cols-[minmax(0,10rem)_1fr_auto] items-center gap-3 text-sm" title={`매매 ${a.trades} · 전세 ${a.jeonse} · 월세 ${a.wolse}`}>
              <span className="truncate font-semibold text-slate-800">{a.name}</span>
              <span className="flex h-3 gap-[2px]" style={{ width: `${(total / max) * 100}%` }}>
                {SERIES.map((s) => { const v = s.key === "sale" ? a.trades : a[s.key]; return v ? <span key={s.key} className="h-full first:rounded-l last:rounded-r" style={{ flex: v, background: s.color }} /> : null; })}
              </span>
              <span className="text-xs text-slate-500"><strong className="text-slate-900">{total}건</strong> (매 {a.trades}·전 {a.jeonse}·월 {a.wolse})</span>
            </li>
          );
        })}</ul>
      </div>

      <ul className="list-disc space-y-1 pl-5 text-xs text-slate-500">{report.notes.map((n) => <li key={n}>{n}</li>)}</ul>
    </div>
  );
}

function DealList({ title, color, rows, empty }: { title: string; color: string; rows: { name: string; meta: string; value: string }[]; empty: string }) {
  return (
    <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
      <h4 className="flex items-center gap-2 font-black text-slate-900"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: color }} />{title}</h4>
      {rows.length ? <ol className="mt-2 divide-y">{rows.map((r, i) => (
        <li key={i} className="flex items-baseline justify-between gap-2 py-2"><span className="min-w-0"><span className="block truncate text-sm font-semibold text-slate-800">{r.name}</span><span className="text-[11px] text-slate-400">{r.meta}</span></span><strong className="shrink-0 text-sm text-slate-900">{r.value}</strong></li>
      ))}</ol> : <p className="mt-2 text-sm text-slate-500">{empty}</p>}
    </div>
  );
}
