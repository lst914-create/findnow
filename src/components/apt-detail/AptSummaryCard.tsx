import {dongPath} from "@/lib/dongUrl";
import Link from "next/link";
import { priceBasisText } from "@/lib/representativePrice";
import { areaText, dotDate, manwonText, type AptSummary, type SummaryDeal } from "@/lib/aptSummaryTypes";

const dealText = (d: SummaryDeal) => `${manwonText(d.amount)} (${areaText(d.areaSqm)}${d.floor ? ` ${d.floor}층` : ""}, ${dotDate(d.date)})`;

/** 단지 핵심 정보. 서버가 첫 HTML에 그대로 넣으므로 확인된 항목만 보여 주고, 모르는 항목은 행을 만들지 않는다. */
export default function AptSummaryCard({ apt, summary, regionCode }: { apt: Record<string, unknown>; summary: AptSummary | null; regionCode: string | null }) {
  const nearby=regionCode&&summary?.hasDeals&&dongPath(regionCode,String(apt.district||""));
  const place = String(apt.region || "").trim();
  const jibun = String(apt.jibun || "").trim();
  const address = String(apt.road_address || apt.jibun_address || (jibun ? `${place} ${jibun}` : place)).trim();
  const households = Number(apt.household_count) || 0;
  const rows: [string, string][] = [];
  if (address) rows.push(["주소", address]);
  if (households) rows.push(["세대수", `${households.toLocaleString()}세대${apt.dong_count ? ` · ${apt.dong_count}개 동` : ""}${apt.floor_top ? ` · 최고 ${apt.floor_top}층` : ""}`]);
  if (apt.approval_date || apt.built_year) rows.push([apt.approval_date ? "사용승인일" : "준공연도", apt.approval_date ? String(apt.approval_date) : `${apt.built_year}년`]);
  // 상단 가격은 대표 평형, 최근 매매는 평형을 가리지 않은 마지막 계약이라 두 금액이 다를 수 있다. 다르면 둘 다 적는다
  const rep = summary?.price, last = summary?.sales[0];
  if (rep && last && Math.abs(rep.areaSqm - last.areaSqm) > 3) rows.push(["대표 평형", `${manwonText(rep.amount)} · ${areaText(rep.areaSqm)} · ${priceBasisText(dotDate(rep.date), rep.count)}`]);
  if (summary?.sales[0]) rows.push(["최근 매매", dealText(summary.sales[0])]);
  if (summary?.jeonse[0]) rows.push(["최근 전세", dealText(summary.jeonse[0])]);
  if (!rows.length) return null;

  return (
    <section aria-label="단지 요약" className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
      <h2 className="text-lg font-bold text-slate-900">{String(apt.name)} 요약</h2>
      <dl className="mt-3 space-y-2 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex gap-3">
            <dt className="w-20 shrink-0 text-slate-500">{label}</dt>
            <dd className="min-w-0 break-keep font-semibold text-slate-800">{value}</dd>
          </div>
        ))}
      </dl>
      {!!summary?.insights?.length && <div className="mt-5 border-t border-slate-100 pt-4">
        <h3 className="font-bold text-slate-900">실거래로 본 {String(apt.name)}</h3>
        <div className="mt-2 space-y-2 break-keep text-sm leading-relaxed text-slate-700">
          {summary.insights.map((line) => <p key={line}>{line}</p>)}
        </div>
        <p className="mt-2 text-xs text-slate-500">신고 기한(계약 후 30일)이 지난 달까지의 국토교통부 신고 거래로 계산했으며, 취소된 거래는 뺐습니다.</p>
      </div>}
      {summary?.range&&<div className="mt-4 rounded-xl bg-slate-50 p-4 text-sm">
        <h3 className="font-bold">전용 {summary.range.area}㎡ 매매 분석</h3>
        <p className="mt-1 text-xs text-slate-500">{summary.range.first} ~ {summary.range.last} · 일반매매 {summary.range.count}건 · 취소 제외</p>
        <p className="mt-2">최저 {manwonText(summary.range.low)} ~ 최고 {manwonText(summary.range.high)}</p>
        <p>최근 계약 {manwonText(summary.range.latest)} · 최고가 대비 {((summary.range.latest/summary.range.high-1)*100).toFixed(1)}%</p>
      </div>}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500">
        {summary?.asOf ? <span>국토교통부 실거래 {dotDate(summary.asOf)} 수집 기준</span> : <span>국토교통부 실거래 신고 기준</span>}
        {nearby && <Link prefetch={false} href={nearby} className="font-semibold text-blue-600">{String(apt.district)} 실거래가 →</Link>}
        {regionCode && <Link prefetch={false} href={`/apt/region/${regionCode}`} className="font-semibold text-blue-600 hover:underline">{String(apt.apiRegion || place)} 다른 단지 보기 →</Link>}
      </div>
    </section>
  );
}
