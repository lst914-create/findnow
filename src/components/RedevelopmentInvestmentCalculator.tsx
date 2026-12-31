"use client";

import { useState } from "react";
import type { RedevelopmentZone } from "@/lib/redevelopment";
import { contribution } from "@/lib/proReport";
import { eokText, marketScope } from "@/lib/zoneMarketText";

type Key = "price" | "deposit" | "appraisal" | "rate" | "union" | "market";
const FIELDS: { key: Key; label: string; unit: string; hint: string }[] = [
  { key: "price", label: "매매가", unit: "만원", hint: "사려는 물건의 가격" },
  { key: "deposit", label: "전세·보증금", unit: "만원", hint: "승계하는 금액, 없으면 비워 두세요" },
  { key: "appraisal", label: "감정평가액", unit: "만원", hint: "종전자산 평가액 (조합 통지서·매도인 확인)" },
  { key: "rate", label: "비례율", unit: "%", hint: "조합 총회·관리처분 자료의 추정 비례율" },
  { key: "union", label: "조합원 분양가", unit: "만원", hint: "신청할 평형의 금액 (분양신청 안내문)" },
  { key: "market", label: "주변 새 아파트 시세", unit: "만원", hint: "선택: 넣으면 시세 차이를 계산합니다" },
];
const money = (manwon: number) => (manwon < 0 ? `-${eokText(-manwon)}` : eokText(manwon));

/** 조합원 분담금 계산. 감정가·비례율·분양가는 구역과 물건마다 달라 대신 채우지 않고, 넣은 값으로만 계산한다. */
export default function RedevelopmentInvestmentCalculator({ zone }: { zone: RedevelopmentZone }) {
  const [text, setText] = useState<Record<Key, string>>({ price: "", deposit: "", appraisal: "", rate: "", union: "", market: "" });
  const v = Object.fromEntries(FIELDS.map((f) => [f.key, Number(text[f.key].replace(/[^\d.]/g, "")) || 0])) as Record<Key, number>;

  const result = contribution({ income: 0, cost: 0, assets: 0, rate: v.rate, mine: v.appraisal, price: v.union });
  const pay = result?.pay ?? null;
  const total = v.price && pay !== null ? v.price + pay : null;
  const rows: [string, string | null][] = [
    ["초기 투자금 (매매가 - 보증금)", v.price ? money(v.price - v.deposit) : null],
    ["프리미엄 (매매가 - 감정평가액)", v.price && v.appraisal ? money(v.price - v.appraisal) : null],
    ["권리가액 (감정평가액 × 비례율)", result?.right != null ? money(result.right) : null],
    [pay !== null && pay < 0 ? "환급금" : "추가 분담금", pay !== null ? money(Math.abs(pay)) : null],
    ["총 투자금 (매매가 + 분담금)", total !== null ? money(total) : null],
    ...(v.market ? [["새 아파트 시세와의 차이", total !== null ? money(v.market - total) : null] as [string, string | null]] : []),
  ];

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4">
      <p className="text-xs leading-relaxed text-slate-600">
        감정평가액·비례율·조합원 분양가는 조합과 물건마다 다릅니다. 조합 안내문이나 매도인에게 확인한 값을 넣어 주세요.
        {zone.market && <> 참고로 {marketScope(zone.market)}의 최근 1년 매매 {zone.market.count.toLocaleString()}건은 가운데 값이 <b className="text-slate-900">{eokText(zone.market.median)}원</b>입니다.</>}
      </p>
      <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-3 sm:grid-cols-3">
        {FIELDS.map((f) => (
          <label key={f.key} className="block min-w-0 text-xs font-semibold text-slate-700">
            {f.label} <span className="font-normal text-slate-400">({f.unit})</span>
            <input
              inputMode="decimal"
              value={text[f.key]}
              onChange={(e) => setText({ ...text, [f.key]: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <span className="mt-1 block text-[11px] font-normal leading-snug text-slate-500">{f.unit === "만원" && v[f.key] ? `= ${eokText(v[f.key])}원` : f.hint}</span>
          </label>
        ))}
      </div>
      <dl className="mt-4 divide-y divide-slate-100 rounded-xl bg-slate-50 px-3 text-xs">
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-center justify-between gap-3 py-2.5">
            <dt className="text-slate-600">{label}</dt>
            <dd className={value ? "shrink-0 text-sm font-black text-slate-900" : "shrink-0 text-slate-400"}>{value ? `${value}원` : "값을 넣어 주세요"}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-[11px] leading-relaxed text-slate-500">취득세·이주비 이자·재건축 부담금은 포함하지 않습니다. 확정 금액은 관리처분계획과 조합 통지로 정해집니다.</p>
    </div>
  );
}
