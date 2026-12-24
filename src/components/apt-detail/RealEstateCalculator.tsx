"use client";

import React, { useMemo, useState } from "react";
import { supplyPyeongFromArea } from "@/lib/representativePrice";
import {
  acquisitionTax,
  brokerageBase,
  brokerageFee,
  brokerageLimit,
  formatWon,
  registrationCost,
  type DealType,
} from "@/lib/realEstateCosts";

type Trade = { dealAmount?: number | string; excluUseAr?: number | string; dealYear?: number; dealMonth?: number; dealDay?: number; isCanceled?: boolean; cdealType?: string; cdealDay?: string; isRight?: boolean };
type Rent = { depositAmount?: number; monthlyRent?: number; excluUseAr?: number | string; dealYear?: number; dealMonth?: number; dealDay?: number };

interface Props {
  aptName: string;
  trades: Trade[];
  rents: Rent[];
  /** 거래가 없을 때 쓸 대표 전용면적(㎡) */
  defaultAreaSqm?: number;
  /** 실거래를 받는 중. 예시 금액이 이 단지 가격처럼 보이지 않게 계산 결과를 감춘다. */
  loading?: boolean;
}

const MAN = 10_000;
const dealKey = (t: { dealYear?: number; dealMonth?: number; dealDay?: number }) =>
  (Number(t.dealYear) || 0) * 10_000 + (Number(t.dealMonth) || 0) * 100 + (Number(t.dealDay) || 0);
const amountOf = (v: unknown) => Number(String(v ?? "").replace(/,/g, "")) || 0;

/** 실거래 기록에서 거래유형·전용면적(㎡, 정수)별 최근 거래금액(원)을 뽑는다. */
function latestPrices(trades: Trade[], rents: Rent[]) {
  const map = new Map<string, { won: number; rent: number; key: number }>();
  const put = (type: DealType, area: number, won: number, rent: number, key: number) => {
    if (!(area > 0) || !(won > 0)) return;
    const k = `${type}|${Math.round(area)}`;
    const prev = map.get(k);
    if (!prev || key > prev.key) map.set(k, { won, rent, key });
  };
  for (const t of trades) {
    if (t.isCanceled || t.isRight || t.cdealType === "O" || String(t.cdealDay || "").trim()) continue;
    put("매매", amountOf(t.excluUseAr), amountOf(t.dealAmount) * MAN, 0, dealKey(t));
  }
  for (const r of rents) {
    const rent = Number(r.monthlyRent) || 0;
    put(rent > 0 ? "월세" : "전세", amountOf(r.excluUseAr), (Number(r.depositAmount) || 0) * MAN, rent * MAN, dealKey(r));
  }
  return map;
}

function Help({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="relative inline-flex">
      <button
        type="button"
        aria-label="설명 보기"
        onClick={() => setOpen((v) => !v)}
        className="ml-1 inline-flex h-4 w-4 items-center justify-center rounded-full border border-slate-300 text-[10px] font-bold text-slate-400"
      >
        ?
      </button>
      {open && (
        <span className="absolute left-0 top-6 z-10 w-64 rounded-xl bg-slate-900 px-3 py-2 text-[11px] font-medium leading-relaxed text-white shadow-lg">
          {text}
        </span>
      )}
    </span>
  );
}

export default function RealEstateCalculator({ aptName, trades, rents, defaultAreaSqm, loading = false }: Props) {
  const prices = useMemo(() => latestPrices(trades, rents), [trades, rents]);

  const [type, setType] = useState<DealType>("매매");
  const [usePyeong, setUsePyeong] = useState(false);

  const areas = useMemo(() => {
    const list = [...new Set([...prices.keys()].filter((k) => k.startsWith(type + "|")).map((k) => Number(k.split("|")[1])))].sort((a, b) => a - b);
    if (!list.length && defaultAreaSqm && defaultAreaSqm > 0) list.push(Math.round(defaultAreaSqm));
    return list;
  }, [prices, type, defaultAreaSqm]);

  const preferredArea = defaultAreaSqm
    ? areas.reduce((best, a) => (Math.abs(a - defaultAreaSqm) < Math.abs(best - defaultAreaSqm) ? a : best), areas[0] ?? 0)
    : areas[0] ?? 0;
  const [areaChoice, setArea] = useState<number | null>(null);
  const area = areaChoice !== null && areas.includes(areaChoice) ? areaChoice : preferredArea;

  const latest = prices.get(`${type}|${area}`);
  const basePrice = latest?.won || (type === "매매" ? 500_000_000 : type === "전세" ? 300_000_000 : 30_000_000);
  const baseRent = latest?.rent || (type === "월세" ? 1_000_000 : 0);

  // 사용자가 움직인 값은 그 거래유형·면적에서만 유지하고, 바뀌면 그 평형의 최근 실거래가로 돌아간다.
  const scope = `${type}|${area}`;
  const [edits, setEdits] = useState<{ scope: string; amount?: number; rent?: number; rate?: number }>({ scope });
  const current = edits.scope === scope ? edits : { scope };
  const edit = (patch: { amount?: number; rent?: number; rate?: number }) => setEdits({ ...current, ...patch, scope });
  const amount = current.amount ?? basePrice;
  const monthlyRent = current.rent ?? baseRent;

  const step = 1_000_000; // 100만원 단위
  const minAmount = Math.max(step, Math.floor((basePrice * 0.5) / step) * step);
  const maxAmount = Math.ceil((basePrice * 1.5) / step) * step;
  const maxRent = Math.max(3_000_000, Math.ceil((baseRent * 2) / MAN) * MAN);

  const base = brokerageBase(type, amount, monthlyRent);
  const limit = brokerageLimit(type, base);
  const rate = Math.min(current.rate ?? limit.rate, limit.rate);
  const fee = brokerageFee(base, rate, limit.cap);

  const tax = type === "매매" ? acquisitionTax(amount, area) : null;
  const reg = type === "매매" ? registrationCost(amount) : null;
  const [showReg, setShowReg] = useState(false);

  const total = amount + fee + (tax?.total ?? 0) + (reg?.total ?? 0);
  const areaLabel = (a: number) => (usePyeong ? `${supplyPyeongFromArea(a)}평` : `${a}㎡`);
  const amountLabel = type === "매매" ? "매매가" : type === "전세" ? "전세 보증금" : "보증금";

  return (
    <div id="real-estate-calculator" className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden scroll-mt-24">
      <div className="px-6 pt-5 pb-4 border-b border-slate-100 flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900">🧮 부동산 계산기</h2>
          <p className="text-xs text-slate-500 mt-0.5">{aptName} 최근 실거래가 기준 · 거래 시 필요한 금액</p>
        </div>
        <button
          type="button"
          onClick={() => setUsePyeong((v) => !v)}
          aria-label={usePyeong ? "㎡로 보기" : "평으로 보기"}
          className="h-9 min-w-9 rounded-full border-2 border-slate-800 px-2 text-xs font-extrabold text-slate-800"
        >
          {usePyeong ? "㎡" : "평"}
        </button>
      </div>

      {loading ? <div aria-hidden="true" className="m-6 h-64 animate-pulse rounded-2xl bg-slate-50" /> : <div className="px-6 py-5 space-y-5">
        <div className="grid grid-cols-2 gap-3">
          <select
            value={type}
            onChange={(e) => setType(e.target.value as DealType)}
            aria-label="거래 유형"
            className="h-12 rounded-xl border border-slate-200 bg-white px-4 text-center text-base font-bold text-slate-800"
          >
            {(["매매", "전세", "월세"] as DealType[]).map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
          <select
            value={area}
            onChange={(e) => setArea(Number(e.target.value))}
            aria-label="전용면적"
            className="h-12 rounded-xl border border-slate-200 bg-white px-4 text-center text-base font-bold text-slate-800"
          >
            {areas.length ? areas.map((a) => <option key={a} value={a}>{areaLabel(a)}</option>) : <option value={0}>면적 정보 없음</option>}
          </select>
        </div>

        <div className="rounded-2xl bg-slate-50 border border-slate-100 px-5 py-5 flex items-center justify-between gap-3">
          <span className="text-sm font-bold text-slate-700">거래 시 필요한 총 금액</span>
          <span className="text-xl sm:text-2xl font-extrabold text-slate-900 whitespace-nowrap">{formatWon(total)}</span>
        </div>

        <div className="space-y-5">
          <Row label={amountLabel} value={formatWon(amount)}>
            <input type="range" min={minAmount} max={maxAmount} step={step} value={Math.min(Math.max(amount, minAmount), maxAmount)}
              onChange={(e) => edit({ amount: Number(e.target.value) })} aria-label={amountLabel} className="w-full accent-slate-800" />
          </Row>

          {type === "월세" && (
            <Row label="월세" value={formatWon(monthlyRent)}>
              <input type="range" min={0} max={maxRent} step={MAN} value={monthlyRent}
                onChange={(e) => edit({ rent: Number(e.target.value) })} aria-label="월세" className="w-full accent-slate-800" />
            </Row>
          )}

          <Row
            label={<>중개보수<Help text={`법정 상한요율 ${(limit.rate * 100).toFixed(1)}%${limit.cap ? `, 한도 ${formatWon(limit.cap)}` : ""}가 기본값이에요. 상한 안에서 협의할 수 있어 슬라이더로 낮춰볼 수 있어요.${type === "월세" ? " 월세는 보증금 + 월세×100(5천만원 미만이면 ×70)을 거래금액으로 봐요." : ""}`} /></>}
            value={<><span className="text-slate-400 mr-1">{(rate * 100).toFixed(2).replace(/\.?0+$/, "")}%</span>{formatWon(fee)}</>}
          >
            <input type="range" min={0} max={limit.rate} step={0.0001} value={rate}
              onChange={(e) => edit({ rate: Number(e.target.value) })} aria-label="중개보수 요율" className="w-full accent-slate-800" />
          </Row>

          {tax && (
            <Row
              label={<>취득세<Help text={`1주택(무주택자 매수) 기준이에요. 취득세 ${(tax.rate * 100).toFixed(2).replace(/\.?0+$/, "")}% ${formatWon(tax.acquisition)} + 지방교육세 ${formatWon(tax.education)}${tax.ruralSpecial ? ` + 농어촌특별세(전용 85㎡ 초과) ${formatWon(tax.ruralSpecial)}` : ""}. 다주택·조정대상지역 중과나 생애최초 감면은 반영하지 않았어요.`} /></>}
              value={formatWon(tax.total)}
            />
          )}

          {reg && (
            <div>
              <Row
                label={
                  <button type="button" onClick={() => setShowReg((v) => !v)} className="inline-flex items-center gap-1 text-left" aria-expanded={showReg}>
                    법무사 비용 <span className={`text-slate-400 transition-transform ${showReg ? "rotate-90" : ""}`}>›</span>
                  </button>
                }
                value={formatWon(reg.total)}
              />
              {showReg && (
                <div className="mt-3 rounded-xl bg-slate-50 px-4 py-3 text-xs text-slate-600 space-y-1.5">
                  <Line k="법무사 보수 (추정)" v={reg.scrivener} />
                  <Line k="인지세" v={reg.stamp} />
                  <Line k="등기신청 수수료" v={reg.registryFee} />
                  <Line k="국민주택채권 할인 (추정)" v={reg.bondDiscount} />
                  <p className="pt-1 text-[11px] text-slate-400">법무사 보수와 채권 할인율은 사무소·지역·시점에 따라 달라요.</p>
                </div>
              )}
            </div>
          )}
        </div>

        <p className="text-[11px] leading-relaxed text-slate-400">
          {latest ? "기본값은 이 평형의 최근 실거래가예요. " : "이 평형의 실거래가가 없어 예시 금액으로 보여드려요. "}
          세금·보수는 참고용 추정치이며 실제 금액은 계약 조건과 개인 상황에 따라 달라질 수 있어요.
        </p>
      </div>}
    </div>
  );
}

function Row({ label, value, children }: { label: React.ReactNode; value: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[6.5rem_1fr_auto] items-center gap-3">
      <span className="text-sm font-semibold text-slate-500 inline-flex items-center">{label}</span>
      <div>{children}</div>
      <span className="text-sm sm:text-base font-bold text-slate-900 text-right whitespace-nowrap">{value}</span>
    </div>
  );
}

function Line({ k, v }: { k: string; v: number }) {
  return (
    <div className="flex justify-between">
      <span>{k}</span>
      <span className="font-semibold text-slate-800">{v.toLocaleString()}원</span>
    </div>
  );
}
