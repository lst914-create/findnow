"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { RedevelopmentZone } from "@/lib/redevelopment";
import type { CompareColumn } from "@/app/api/redevelopment/compare/route";
import { formatBillionPriceText } from "@/lib/representativePrice";

type Infra = Pick<CompareColumn, "station" | "school">;
type SalePrice = { amount: number; areaSqm: number; dealDate: string } | null;

const dist = (m?: number | null) => (m == null ? "" : m >= 1000 ? `${(m / 1000).toFixed(1)}km` : `${m}m`);
const eok = (manwon: number) => (manwon >= 10000 ? `${(manwon / 10000).toFixed(1).replace(/\.0$/, "")}억` : `${manwon.toLocaleString()}만`);
const pyeong = (sqm: number) => Math.round(sqm / 3.3058);
// "석관1의7구역 가로주택정비사업조합" → "석관1의7구역" (표 머리글은 짧게, 전체 이름은 title로)
const shortName = (n: string) => n.replace(/\s*(\S*정비사업조합|\S*정비사업|조합)$/, "") || n;
// 원장 유형 표기 "1)재개발(주택정비)" → "재개발(주택정비)", 끝의 "정비사업…" 제거
const cleanType = (t = "") => t.replace(/^\d+\)\s*/, "").replace(/정비사업.*$/, "") || "정비사업";

/** 정비구역 상세: 현재 구역 + 인근 비슷한 정비사업·가장 가까운 아파트 3~4곳 비교표 (모든 구역 공통). */
export default function RenewalCompareTable({ zone }: { zone: RedevelopmentZone }) {
  const [data, setData] = useState<{ base: Infra; peers: CompareColumn[] } | null>(null);
  const [sale, setSale] = useState<Record<string, SalePrice>>({});
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  const typeLabel = zone.registry?.typeLabel || zone.type;
  useEffect(() => {
    if (!zone.lat || !zone.lng) return;
    const controller = new AbortController();
    const q = new URLSearchParams({ id: zone.id, lat: String(zone.lat), lng: String(zone.lng), type: typeLabel });
    fetch(`/api/redevelopment/compare?${q}`, { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then(async (json: { base: Infra; peers: CompareColumn[] }) => {
        setData(json); setState("ready");
        const apts = json.peers.filter((p) => p.kind === "apt");
        if (!apts.length) return;
        const res = await fetch("/api/transactions/marker-prices", {
          method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal,
          body: JSON.stringify({ months: 60, apartments: apts.map((a) => ({ id: a.id, areaSqm: a.areaSqm || 0 })) }),
        });
        if (!res.ok) return;
        const body = (await res.json()) as { prices?: Record<string, { sale?: SalePrice } | null> };
        setSale(Object.fromEntries(apts.map((a) => [a.id, body.prices?.[a.id]?.sale ?? null])));
      })
      .catch((e: unknown) => { if (!(e instanceof DOMException && e.name === "AbortError")) setState("error"); });
    return () => controller.abort();
  }, [zone.id, zone.lat, zone.lng, typeLabel]);

  if (!zone.lat || !zone.lng) return null;
  if (state === "loading") return <div className="h-64 animate-pulse rounded-2xl bg-slate-100" aria-label="비교표 불러오는 중" />;
  if (state === "error" || !data) return <p className="rounded-2xl border border-slate-200 p-4 text-xs text-slate-500">인근 비교 자료를 불러오지 못했습니다.</p>;
  if (!data.peers.length) return <p className="rounded-2xl border border-slate-200 p-4 text-xs text-slate-500">반경 2.5km 안에 비교할 정비구역·아파트가 없습니다.</p>;

  const basePrice = zone.avgLandPricePerPyeongManwon ? `대지 ${Math.round(zone.avgLandPricePerPyeongManwon).toLocaleString()}만/평` : zone.recentTradePriceDisplay && zone.recentTradePriceDisplay !== "-" ? formatBillionPriceText(zone.recentTradePriceDisplay) : null;
  const zones = data.peers.filter((p) => p.kind === "zone").length, apts = data.peers.length - zones;
  const columns: (CompareColumn & { base?: boolean })[] = [
    { kind: "zone", id: zone.id, name: zone.name, href: null, label: typeLabel, distanceM: null, stage: zone.status, stageDate: zone.statusDate,
      units: zone.totalUnits || null, generalRatio: zone.generalRatio || null, areaM2: zone.zoneAreaM2 || null, landPricePerPyeong: zone.avgLandPricePerPyeongManwon || null,
      priceDisplay: basePrice, lat: zone.lat, lng: zone.lng, station: data.base.station, school: data.base.school, base: true },
    ...data.peers,
  ];

  const rows: { label: string; highlight?: boolean; render: (c: CompareColumn & { base?: boolean }) => React.ReactNode }[] = [
    { label: "구분", render: (c) => <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${c.kind === "apt" ? "bg-sky-50 text-sky-700" : "bg-violet-50 text-violet-700"}`}>{c.kind === "apt" ? "아파트" : cleanType(c.label)}</span> },
    { label: "진행단계 / 준공", render: (c) => (c.kind === "apt" ? (c.builtYear ? `${c.builtYear}년 준공` : "-") : <>{c.stage || "-"}{c.stageDate && c.stageDate !== "-" ? <span className="block text-[11px] font-medium text-slate-400">{c.stageDate}</span> : null}</>) },
    { label: "세대수", render: (c) => (c.units ? `${c.kind === "zone" ? "계획 " : ""}${c.units.toLocaleString()}세대` : "-") },
    { label: "면적 / 대표 평형", render: (c) => (c.kind === "apt" ? (c.areaSqm ? <>{c.areaSqm}㎡<span className="block text-[11px] font-medium text-slate-400">약 {pyeong(c.areaSqm)}평</span></> : "-") : c.areaM2 ? `구역 ${(c.areaM2 / 10000).toFixed(1)}만㎡` : c.generalRatio ? `일반분양 ${c.generalRatio}%` : "-") },
    { label: "시세", highlight: true, render: (c) => {
      if (c.kind === "apt") {
        const s = sale[c.id];
        if (s === undefined) return <span className="text-slate-400">조회 중</span>;
        return s ? <>{`매매 ${eok(s.amount)}`}<span className="block text-[11px] font-medium text-indigo-400">{s.areaSqm ? `${Math.round(s.areaSqm)}㎡ · ` : ""}{s.dealDate?.slice(0, 7)}</span></> : <span className="text-slate-400">매매 실거래 없음</span>;
      }
      return c.landPricePerPyeong ? `대지 ${Math.round(c.landPricePerPyeong).toLocaleString()}만/평` : c.priceDisplay || <span className="text-slate-400">자료 없음</span>;
    } },
    { label: "현재 구역에서", render: (c) => (c.base ? "기준" : dist(c.distanceM)) },
    { label: "인근 역", render: (c) => (c.station ? <>{c.station.name}<span className="block text-[11px] font-medium text-slate-400">{c.station.line} · {dist(c.station.distanceM)}</span></> : "-") },
    { label: "인근 초등학교", render: (c) => (c.school ? <>{c.school.name.replace(/^서울/, "")}<span className="block text-[11px] font-medium text-slate-400">{dist(c.school.distanceM)}</span></> : "-") },
  ];

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h4 className="text-sm font-black text-slate-900">인근 구역·아파트 비교</h4>
          <p className="mt-0.5 text-[11px] text-slate-500">반경 2.5km 안 {zones ? `비슷한 정비사업 ${zones}곳` : ""}{zones && apts ? "과 " : ""}{apts ? `가장 가까운 아파트 ${apts}곳` : ""}을 골랐어요.</p>
        </div>
        <span className="text-[10px] text-slate-400">시세: 국토교통부 실거래 · 역/학교: 카카오 직선거리</span>
      </div>
      <div className="-mx-1 overflow-x-auto px-1 pb-1">
        <table className="w-full table-fixed border-separate border-spacing-1.5 text-center text-xs sm:text-[13px]" style={{ minWidth: 92 + columns.length * 118 }}>
          <colgroup><col style={{ width: 92 }} />{columns.map((c) => <col key={c.id} />)}</colgroup>
          <thead>
            <tr>
              <th />
              {columns.map((c) => (
                <th key={c.id} className={`rounded-xl px-2 py-2.5 align-top font-black ${c.base ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-800"}`}>
                  {c.href ? <Link href={c.href} title={c.name} className="line-clamp-2 break-keep hover:underline">{shortName(c.name)}</Link> : <span title={c.name} className="line-clamp-2 break-keep">{shortName(c.name)}</span>}
                  {c.base && <span className="mt-0.5 block text-[10px] font-bold text-indigo-100">현재 구역</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label}>
                <td className="whitespace-nowrap pr-1 text-left text-[11px] font-semibold text-slate-500 sm:text-xs">{row.label}</td>
                {columns.map((c) => (
                  <td key={c.id} className={`break-keep rounded-xl px-2 py-2.5 font-bold leading-tight ${row.highlight ? "bg-indigo-50 text-indigo-700" : c.base ? "bg-indigo-50/40 text-slate-900" : "bg-slate-50 text-slate-800"}`}>
                    {row.render(c)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
