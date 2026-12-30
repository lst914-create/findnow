"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ApartmentPicker, RegionSelect } from "@/components/PartnerFormPickers";
import { loadApartmentTransactions, type ApartmentTransactionsPayload } from "@/lib/apartmentTransactionsClient";
import type { Apartment } from "@/lib/apartments";
import { areaChoices, metricsFor, monthlySeries, type CompareInput, type CompareMetrics } from "@/lib/compareAnalysis";
import { isRegulated, RULES_AS_OF, saleProceeds, upgradePlan, won, type UpgradePlan } from "@/lib/upgradeCalc";

type Picked = { id: string; name: string; region: string; district: string };
type Candidate = Picked & { km: number; price: number; areaSqm: number; pyeong: number; dealDate: string; builtYear: number | null; households: number; morePct: number; newLoan: number };

const box = "space-y-4 rounded-3xl border border-slate-200 bg-white p-5 sm:p-7";
const PAST = [1, 3, 5] as const;

/** 고른 단지의 실거래를 받아 평형 목록과 평형별 시세를 만든다. */
function useHome(picked: Picked | null) {
  const [loaded, setLoaded] = useState<{ id: string; data: ApartmentTransactionsPayload | null } | null>(null);
  useEffect(() => {
    if (!picked) return;
    let alive = true;
    loadApartmentTransactions(picked.id, { name: picked.name, region: picked.region, district: picked.district })
      .then((data) => { if (alive) setLoaded({ id: picked.id, data }); })
      .catch(() => { if (alive) setLoaded({ id: picked.id, data: null }); });
    return () => { alive = false; };
  }, [picked]);
  const [area, setArea] = useState<{ id: string; area: number } | null>(null);

  const ready = picked && loaded?.id === picked.id ? loaded : null;
  const input = useMemo<CompareInput | null>(() => {
    if (!picked || !ready?.data) return null;
    const rightsOnly = !ready.data.trades.length && ready.data.rights.length > 0;
    return { apt: { id: picked.id, name: picked.name, region: picked.region, district: picked.district } as Apartment, trades: rightsOnly ? ready.data.rights : ready.data.trades, rents: ready.data.rents, rightsOnly };
  }, [picked, ready]);
  const options = useMemo(() => (input ? areaChoices([input]).map((c) => metricsFor(input, c.areas[0])).filter((m) => m.sale > 0) : []), [input]);
  const selected: CompareMetrics | null = options.find((o) => picked && area?.id === picked.id && o.area === area.area) || options[0] || null;
  return { loading: Boolean(picked) && !ready, failed: Boolean(ready && !ready.data), input, options, selected, pick: (value: number) => picked && setArea({ id: picked.id, area: value }) };
}

/** 만원 단위 금액 입력. 바로 아래에 "3억 5,000만원"처럼 읽어 준다. */
function Money({ label, value, onChange, hint }: { label: string; value: number; onChange: (value: number) => void; hint?: string }) {
  return (
    <label className="block text-xs font-bold text-slate-600">{label}
      <span className="mt-1 flex items-center rounded-xl border border-slate-200 bg-white pr-3 focus-within:border-blue-500">
        <input inputMode="numeric" value={value ? value.toLocaleString() : ""} placeholder="0" onChange={(e) => onChange(Math.min(9_999_999, Number(e.target.value.replace(/\D/g, "")) || 0))} className="w-full min-w-0 rounded-xl px-3 py-3 text-right text-base font-bold text-slate-900 outline-none" />
        <span className="shrink-0 text-xs text-slate-500">만원</span>
      </span>
      <span className="mt-1 block text-right text-[11px] font-medium text-slate-500">{value ? won(value) : hint || " "}</span>
    </label>
  );
}
function Count({ label, value, onChange, unit, step = 1, max }: { label: string; value: number; onChange: (value: number) => void; unit: string; step?: number; max: number }) {
  return (
    <label className="block text-xs font-bold text-slate-600">{label}
      <span className="mt-1 flex items-center rounded-xl border border-slate-200 bg-white pr-3 focus-within:border-blue-500">
        <input type="number" inputMode="decimal" min={0} max={max} step={step} value={value} onChange={(e) => onChange(Math.min(max, Math.max(0, Number(e.target.value) || 0)))} className="w-full min-w-0 rounded-xl px-3 py-3 text-right text-base font-bold text-slate-900 outline-none" />
        <span className="shrink-0 text-xs text-slate-500">{unit}</span>
      </span>
    </label>
  );
}
const Row = ({ label, value, strong, minus }: { label: ReactNode; value: number; strong?: boolean; minus?: boolean }) => (
  <div className={`flex items-baseline justify-between gap-3 py-2 ${strong ? "border-t border-slate-200 text-base font-extrabold text-slate-900" : "text-sm text-slate-600"}`}>
    <span className="break-keep">{label}</span><span className="shrink-0 tabular-nums">{minus && value > 0 ? "− " : ""}{won(value)}</span>
  </div>
);

function AreaChips({ home }: { home: ReturnType<typeof useHome> }) {
  if (home.loading) return <p className="text-sm text-slate-500">실거래가를 불러오는 중…</p>;
  if (home.failed) return <p role="alert" className="text-sm text-rose-700">실거래가를 불러오지 못했어요. 시세를 직접 적어 주세요.</p>;
  if (!home.input) return null;
  if (!home.options.length) return <p className="text-sm text-slate-500">최근 5년 매매 거래가 없어요. 시세를 직접 적어 주세요.</p>;
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {home.options.map((o) => (
          <button key={o.area} type="button" aria-pressed={o === home.selected} onClick={() => home.pick(o.area)} className={`rounded-full border px-3 py-1.5 text-xs font-bold ${o === home.selected ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200 text-slate-600"}`}>{o.pyeong}평 <span className="font-medium">({Math.round(o.area)}㎡)</span></button>
        ))}
      </div>
      {home.selected && <p className="mt-2 text-xs text-slate-500">최근 실거래 {won(home.selected.sale)} · {home.selected.saleDate}{home.input.rightsOnly ? " · 입주권·분양권 거래" : ""}</p>}
    </div>
  );
}

export default function UpgradeClient() {
  const [homeRegion, setHomeRegion] = useState("");
  const [targetRegion, setTargetRegion] = useState("");
  const [homeApt, setHomeApt] = useState<Picked | null>(null);
  const [targetApt, setTargetApt] = useState<Picked | null>(null);
  const home = useHome(homeApt), target = useHome(targetApt);
  // 시세를 직접 고치면 그 단지·평형에만 적용한다
  const [homePrice, setHomePrice] = useState<{ key: string; value: number } | null>(null);
  const [targetPrice, setTargetPrice] = useState<{ key: string; value: number } | null>(null);
  const [f, setF] = useState({ bought: 0, holdYears: 5, liveYears: 5, regulatedWhenBought: true, loan: 0, deposit: 0, cash: 0, income: 0, otherYearly: 0, ratePct: 4.5, moving: 500 });
  const set = <K extends keyof typeof f>(key: K) => (value: (typeof f)[K]) => setF((old) => ({ ...old, [key]: value }));

  const homeKey = `${homeApt?.id}:${home.selected?.area ?? ""}`, targetKey = `${targetApt?.id}:${target.selected?.area ?? ""}`;
  const homeNow = homePrice?.key === homeKey ? homePrice.value : home.selected?.sale || 0;
  const targetNow = targetPrice?.key === targetKey ? targetPrice.value : target.selected?.sale || 0;

  const now = { price: homeNow, region: homeApt?.region || "", bought: f.bought, holdYears: f.holdYears, liveYears: f.liveYears, regulatedWhenBought: f.regulatedWhenBought, loan: f.loan, deposit: f.deposit };
  const homeReady = Boolean(homeApt && homeNow > 0 && f.bought > 0);
  const plan = homeReady && targetApt && targetNow > 0 ? upgradePlan(now, f, { price: targetNow, areaSqm: target.selected?.area || 84, region: targetApt.region }) : null;

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-2xl space-y-5">
        <header>
          <Link href="/" className="text-sm font-bold text-blue-700">← 찾아줘 홈</Link>
          <h1 className="mt-4 text-2xl font-black text-slate-900 sm:text-3xl">상급지 갈아타기</h1>
          <p className="mt-2 break-keep text-sm leading-6 text-slate-600">지금 집을 팔고 더 좋은 곳으로 옮길 수 있는지, 얼마가 필요한지 실거래가로 계산해 드려요.</p>
        </header>

        <section className={box}>
          <h2 className="text-lg font-black text-slate-900">1. 지금 사는 집</h2>
          {!homeApt && <RegionSelect label="지금 사는 지역" value={homeRegion} onChange={setHomeRegion} />}
          <ApartmentPicker label="지금 사는 단지" hint={homeRegion ? "" : "지역을 먼저 고르면 그 안에서만 찾아요."} region={homeRegion} value={homeApt} onPick={(apt) => { setHomeApt(apt); if (apt) setF((old) => ({ ...old, regulatedWhenBought: isRegulated(apt.region) })); }} />
          {homeApt && <>
            <AreaChips home={home} />
            <div className="grid grid-cols-2 gap-3">
              <Money label="지금 시세" value={homeNow} onChange={(value) => setHomePrice({ key: homeKey, value })} />
              <Money label="살 때 가격" value={f.bought} onChange={set("bought")} hint="꼭 적어 주세요" />
              <Money label="남은 주택대출" value={f.loan} onChange={set("loan")} />
              <Money label="돌려줄 전세보증금" value={f.deposit} onChange={set("deposit")} hint="세입자가 있을 때만" />
              <Count label="보유한 기간" unit="년" max={60} value={f.holdYears} onChange={set("holdYears")} />
              <Count label="실제 거주한 기간" unit="년" max={60} value={f.liveYears} onChange={set("liveYears")} />
            </div>
            {f.liveYears < 2 && (
              <label className="flex items-start gap-2 text-sm text-slate-700"><input type="checkbox" checked={f.regulatedWhenBought} onChange={(e) => set("regulatedWhenBought")(e.target.checked)} className="mt-1 h-4 w-4 shrink-0" /><span className="break-keep">살 때 이 지역이 조정대상지역이었어요. (이 경우 2년을 살아야 양도세가 비과세돼요)</span></label>
            )}
          </>}
        </section>

        <section className={box}>
          <h2 className="text-lg font-black text-slate-900">2. 쓸 수 있는 돈</h2>
          <div className="grid grid-cols-2 gap-3">
            <Money label="모아 둔 돈" value={f.cash} onChange={set("cash")} />
            <Money label="연소득 (세전, 부부 합산)" value={f.income} onChange={set("income")} hint="비우면 소득 한도는 빼고 계산" />
            <Money label="다른 대출의 1년 상환액" value={f.otherYearly} onChange={set("otherYearly")} />
            <Money label="이사·수리비" value={f.moving} onChange={set("moving")} />
            <Count label="새 대출 금리" unit="%" step={0.1} max={15} value={f.ratePct} onChange={set("ratePct")} />
          </div>
          <p className="text-xs text-slate-500">적은 금액은 계산에만 쓰고 저장하지 않아요.</p>
        </section>

        <section className={box}>
          <h2 className="text-lg font-black text-slate-900">3. 가고 싶은 집</h2>
          {!targetApt && <RegionSelect label="옮기고 싶은 지역" value={targetRegion} onChange={setTargetRegion} />}
          <ApartmentPicker label="옮기고 싶은 단지" hint={targetRegion ? "" : "지역을 먼저 고르면 그 안에서만 찾아요."} region={targetRegion} value={targetApt} onPick={setTargetApt} />
          {targetApt ? <>
            <AreaChips home={target} />
            <Money label="옮길 집 시세" value={targetNow} onChange={(value) => setTargetPrice({ key: targetKey, value })} />
          </> : homeReady && home.selected ? (
            <Candidates key={`${homeKey}:${homeNow}:${JSON.stringify(f)}`} body={{ aptId: homeApt!.id, price: homeNow, areaSqm: home.selected.area, own: saleProceeds(now).net + f.cash, income: f.income, otherYearly: f.otherYearly, ratePct: f.ratePct, moving: f.moving }} onPick={(apt) => setTargetApt(apt)} />
          ) : <p className="text-sm text-slate-500">지금 집의 시세와 살 때 가격을 적으면, 갈 수 있는 상급지를 찾아 드려요.</p>}
        </section>

        {targetApt && !plan && <p className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-900">{!homeApt ? "지금 사는 단지를 골라 주세요." : !homeNow ? "지금 집 시세를 적어 주세요." : !f.bought ? "지금 집을 살 때 가격을 적으면 결과가 나와요." : "옮길 집 시세를 적어 주세요."}</p>}
        {plan && homeApt && targetApt && (
          <Result plan={plan} home={homeApt} target={targetApt} homePrice={homeNow} targetPrice={targetNow} form={f}
            history={home.input && target.input && home.selected && target.selected ? monthlySeries([home.input, target.input], [home.selected.area, target.selected.area]) : null} />
        )}
      </div>
    </main>
  );
}

function Candidates({ body, onPick }: { body: Record<string, unknown>; onPick: (apt: Picked) => void }) {
  const [state, setState] = useState<{ items?: Candidate[]; total?: number; error?: string; busy?: boolean }>({});
  async function find() {
    setState({ busy: true });
    const response = await fetch("/api/upgrade-candidates", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const data = (await response?.json().catch(() => null)) as { items?: Candidate[]; total?: number; error?: string } | null;
    setState(response?.ok && data?.items ? data : { error: data?.error || "찾지 못했어요. 잠시 뒤 다시 시도해 주세요." });
  }
  return (
    <div className="space-y-3">
      <button type="button" disabled={state.busy} onClick={find} className="w-full rounded-xl bg-blue-600 py-3.5 text-sm font-extrabold text-white disabled:opacity-50">{state.busy ? "실거래가를 비교하는 중…" : "내 돈으로 갈 수 있는 상급지 찾기"}</button>
      <p className="break-keep text-xs leading-5 text-slate-500">지금 집에서 25km 안, 비슷한 면적, 300세대 이상 단지 가운데 전용면적당 가격이 10% 넘게 비싼 곳을 찾아요.</p>
      {state.error && <p role="alert" className="text-sm text-rose-700">{state.error}</p>}
      {state.items?.length === 0 && <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">지금 조건으로 살 수 있는 상급지가 없어요. 위에서 가고 싶은 단지를 직접 고르면 얼마가 모자라는지 알려 드려요.</p>}
      {Boolean(state.items?.length) && <>
        <p className="text-xs font-bold text-slate-600">{state.total!.toLocaleString()}곳 중 면적당 가격이 높은 {state.items!.length}곳</p>
        <ul className="divide-y overflow-hidden rounded-2xl border border-slate-200">
          {state.items!.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => onPick(c)} className="flex w-full items-start justify-between gap-3 px-4 py-3 text-left hover:bg-slate-50">
                <span className="min-w-0"><b className="block truncate text-sm text-slate-900">{c.name}</b><span className="block text-xs text-slate-500">{c.region} {c.district} · 전용 {Math.round(c.areaSqm)}㎡ · {c.km}km{c.builtYear ? ` · ${c.builtYear}년` : ""}</span></span>
                <span className="shrink-0 text-right"><b className="block text-sm text-slate-900">{won(c.price)}</b><span className="block text-xs font-bold text-blue-600">면적당 {c.morePct}% 높음</span></span>
              </button>
            </li>
          ))}
        </ul>
      </>}
    </div>
  );
}

/** 몇 년 전 그달 전후(±3개월)에서 가장 가까운 월평균 */
function priceAgo(series: Array<Record<string, string | number>>, id: string, years: number) {
  const center = series.length - 1 - years * 12;
  for (let gap = 0; gap <= 3; gap += 1) for (const i of [center + gap, center - gap]) {
    const value = Number(series[i]?.[id]);
    if (value > 0) return value;
  }
  return 0;
}

function Result({ plan, home, target, homePrice, targetPrice, form, history }: {
  plan: UpgradePlan; home: Picked; target: Picked; homePrice: number; targetPrice: number;
  form: { ratePct: number; loan: number; income: number; moving: number; cash: number; holdYears: number };
  history: Array<Record<string, string | number>> | null;
}) {
  const regulated = isRegulated(target.region);
  const { gains } = plan.sale;
  const past = history ? PAST.flatMap((years) => {
    const h = priceAgo(history, home.id, years), t = priceAgo(history, target.id, years);
    if (!h || !t) return [];
    const homeUp = homePrice - h, targetUp = targetPrice - t;
    return [{ years, homeUp, targetUp, net: targetUp - homeUp - plan.switching - plan.extraInterest * years }];
  }) : [];
  const breakEven = plan.switching + plan.extraInterest * 5;

  return (
    <div className="space-y-5" aria-live="polite">
      <section className={`rounded-3xl p-6 text-white ${plan.possible ? "bg-blue-700" : "bg-slate-800"}`}>
        <p className="text-sm opacity-90">{home.name} → {target.name}</p>
        <h2 className="mt-1 break-keep text-2xl font-black">{plan.possible ? (plan.gap > 0 ? `${won(plan.newLoan)}을 빌리면 갈아탈 수 있어요` : "대출 없이 갈아탈 수 있어요") : `${won(plan.shortage)}이 모자라요`}</h2>
        <p className="mt-2 break-keep text-sm leading-6 opacity-90">
          {plan.possible ? (plan.gap > 0 ? `30년 동안 매달 약 ${won(plan.monthly)}을 갚아요.` : `${won(-plan.gap)}이 남아요.`) : `최대 ${won(plan.loan.limit)}까지 빌린다고 봤어요. ${won(plan.shortage)}을 더 모으거나 더 싼 집을 골라야 해요.`}
        </p>
      </section>

      <section className={box}>
        <h2 className="text-lg font-black text-slate-900">비용은 얼마나 드나요?</h2>
        <div>
          <h3 className="text-sm font-extrabold text-slate-900">지금 집을 팔면</h3>
          <Row label="파는 값" value={homePrice} />
          {form.loan > 0 && <Row label="남은 대출 갚기" value={form.loan} minus />}
          {plan.sale.net !== homePrice - form.loan - gains.tax - plan.sale.fee && <Row label="전세보증금 돌려주기" value={homePrice - form.loan - gains.tax - plan.sale.fee - plan.sale.net} minus />}
          <Row label={gains.tax ? "양도세 (지방소득세 포함)" : gains.exempt ? "양도세 (1주택 비과세)" : "양도세"} value={gains.tax} minus />
          <Row label="중개보수" value={plan.sale.fee} minus />
          <Row label="손에 남는 돈" value={plan.sale.net} strong />
        </div>
        <div>
          <h3 className="text-sm font-extrabold text-slate-900">새집을 사면</h3>
          <Row label="사는 값" value={targetPrice} />
          <Row label="취득세" value={plan.buy.tax} />
          <Row label="등기 비용" value={plan.buy.registration} />
          <Row label="중개보수" value={plan.buy.fee} />
          <Row label="이사·수리비" value={form.moving} />
          <Row label="모두 필요한 돈" value={plan.need} strong />
        </div>
        <div className="rounded-2xl bg-slate-50 px-4 py-2">
          <Row label="필요한 돈" value={plan.need} />
          <Row label="지금 집에서 남는 돈 + 모아 둔 돈" value={plan.own} minus />
          <Row label={plan.gap >= 0 ? "더 필요한 돈" : "남는 돈"} value={Math.abs(plan.gap)} strong />
          <Row label="빌릴 수 있는 최대 금액" value={plan.loan.limit} />
          <p className="pb-2 text-xs leading-5 text-slate-500">{plan.loan.reason === "소득" ? "연소득(DSR 40%) 때문에 정해진 한도예요." : plan.loan.reason === "정부 상한" ? `집값에 따른 정부 상한 ${won(plan.loan.cap || 0)}이 적용됐어요.` : `집값의 ${plan.loan.ltvPct}%까지로 봤어요.`}{!form.income && " 연소득을 적지 않아 소득 한도는 빠져 있어요."}</p>
        </div>
      </section>

      <section className={box}>
        <h2 className="text-lg font-black text-slate-900">얼마나 이득인가요?</h2>
        {past.length ? (
          <div className="space-y-3">
            <p className="break-keep text-sm text-slate-600">과거에 옮겼다면 지금 어땠을지, 옮기는 비용과 늘어난 이자까지 빼고 견줘 봤어요.</p>
            {past.map((p) => (
              <div key={p.years} className="rounded-2xl border border-slate-200 p-4">
                <p className="flex items-baseline justify-between gap-2 text-sm font-extrabold text-slate-900"><span>{p.years}년 전에 옮겼다면</span><span className={p.net >= 0 ? "text-rose-600" : "text-blue-700"}>{won(Math.abs(p.net))} {p.net >= 0 ? "이득" : "손해"}</span></p>
                <p className="mt-1 text-xs leading-5 text-slate-500">지금 집 {p.homeUp >= 0 ? "+" : ""}{won(p.homeUp)} · 새집 {p.targetUp >= 0 ? "+" : ""}{won(p.targetUp)}</p>
              </div>
            ))}
          </div>
        ) : <p className="text-sm text-slate-600">두 단지의 과거 거래가 부족해 견줘 볼 수 없어요.</p>}
        <p className="break-keep rounded-2xl bg-slate-50 p-4 text-sm leading-6 text-slate-700">앞으로 5년 동안 새집이 지금 집보다 <b>{won(breakEven)}</b> 넘게 더 올라야 옮긴 비용을 되찾아요. (옮기는 비용 {won(plan.switching)}{plan.extraInterest > 0 ? `, 늘어난 이자 1년 ${won(plan.extraInterest)}` : ""})</p>
        <p className="text-xs leading-5 text-slate-500">옮기는 비용과 대출은 지금 기준이에요. 과거 가격이 올랐다고 앞으로도 오르는 것은 아니에요.</p>
      </section>

      <section className={box}>
        <h2 className="text-lg font-black text-slate-900">어떻게 해야 하나요?</h2>
        <ol className="space-y-4 text-sm leading-6 text-slate-700">
          <Step n={1} title="은행에서 대출 한도부터 확인">{plan.gap > 0 ? `${won(plan.newLoan)}을 빌릴 수 있는지, 지금 대출의 중도상환수수료는 얼마인지 물어보세요.` : "지금 대출의 중도상환수수료를 물어보세요."}</Step>
          <Step n={2} title="지금 집을 먼저 내놓기">집을 팔고 나서 사면 자금이 막힐 위험이 줄어요. 새집 계약은 지금 집 계약금을 받은 뒤가 안전해요.</Step>
          {regulated && <Step n={3} title="토지거래허가 받기">{target.region} 아파트는 계약 전에 시·군·구청 허가가 필요하고, 산 뒤 2년 동안 직접 살아야 해요. 전세를 끼고 살 수 없어요.</Step>}
          <Step n={regulated ? 4 : 3} title="잔금 날짜 맞추기">지금 집 잔금을 받는 날과 새집 잔금을 내는 날을 같은 날로 맞추면 임시로 빌릴 돈이 필요 없어요.</Step>
          <Step n={regulated ? 5 : 4} title={`새집을 먼저 사면 ${plan.disposalYears}년 안에 팔기`}>{plan.disposalYears === 2 ? "두 집 모두 조정대상지역이라" : "일시적 2주택은"} 새집을 산 날부터 {plan.disposalYears}년 안에 지금 집을 팔아야 양도세 비과세를 받을 수 있어요. 지금 집을 산 지 1년이 지난 뒤 새집을 사야 해요. 대출을 받으면 은행이 정한 처분 기한이 더 짧을 수 있어요.</Step>
          {homePrice > 120000 && gains.gain > 0 && <Step n={regulated ? 6 : 5} title="파는 시기 확인">2028년부터 양도세 공제가 실제 거주한 기간 중심으로 바뀌어요. 거주한 기간이 짧다면 2027년 안에 파는 것과 세금을 견줘 보세요.</Step>}
        </ol>
      </section>

      <p className="break-keep px-1 text-xs leading-5 text-slate-500">{RULES_AS_OF} 세법과 대출 규제로 계산한 추정치예요. 1세대 1주택자가 한 채로 옮기는 경우만 다루며, 다주택·공동명의·상속·입주권은 결과가 달라요. 계약 전에 세무사와 은행에 꼭 확인하세요.</p>
      <Link href={`/compare?ids=${encodeURIComponent(home.id)},${encodeURIComponent(target.id)}`} className="block rounded-xl border border-slate-300 bg-white py-3.5 text-center text-sm font-extrabold text-slate-700">두 단지 자세히 비교하기</Link>
    </div>
  );
}
const Step = ({ n, title, children }: { n: number; title: string; children: ReactNode }) => (
  <li className="flex gap-3"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-blue-100 text-xs font-black text-blue-700">{n}</span><div><b className="text-slate-900">{title}</b><p className="break-keep">{children}</p></div></li>
);
