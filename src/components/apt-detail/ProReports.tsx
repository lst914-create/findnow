"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import ReportPrintButton from "./ReportPrintButton";
import { REPORT_SECTIONS } from "@/types/report";
import { formatPriceToKorean as won } from "@/lib/representativePrice";
import { areaKey, areaOptions, average, contribution, dateOf, jeonseGap, jeonseOnly, priceHistory, pricePosition, validTrades, type Rent, type Trade } from "@/lib/proReport";
import { acquisitionTax, capitalGainsTax, holdingTax, type HouseCount } from "@/lib/taxCalc";
import { CURRENT_TAX_POLICY, checkTaxPolicyExpiration } from "@/lib/taxPolicy";
import { bandOf, dongOf, type PriceStat, type RegionPriceFile } from "@/lib/regionPrice";
import type { SupplyVolumeResponse } from "@/types/supplyVolume";
import type { NearbyRedevelopmentResponse } from "@/types/redevelopmentNearby";

type Place = { name: string; type?: string; category?: string; distanceMeters: number; walkMinutes?: number };
type Infra = { subways?: Place[]; schools?: Place[]; parks?: Place[]; conveniences?: Place[]; childcare?: Record<string, Place[] | null>; schoolLookupFailed?: boolean } | null;
export type ReportApt = { id: string; name: string; region?: string; district?: string; umd_nm?: string; area_sqm?: number; built_year?: number; household_count?: number };
type Data = { apt: ReportApt; trades: Trade[]; rents: Rent[]; infra: Infra; loading: boolean };

const signed = (n: number, unit = "%") => `${n > 0 ? "+" : ""}${n.toLocaleString("ko-KR")}${unit}`;
const ink = (n: number) => (n > 0 ? "text-rose-700" : n < 0 ? "text-blue-700" : "text-slate-600");
const meters = (m: number) => (m < 1000 ? `${Math.round(m)}m` : `${(m / 1000).toFixed(1)}km`);

function Block({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="break-inside-avoid rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      <h4 className="font-extrabold text-slate-900">{title}</h4>
      {note && <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{note}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}
const Empty = ({ children }: { children: ReactNode }) => <p className="rounded-xl bg-slate-50 px-4 py-5 text-center text-sm text-slate-600">{children}</p>;
function Facts({ rows }: { rows: { label: string; value: ReactNode; sub?: ReactNode }[] }) {
  return (
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {rows.map((r) => (
        <div key={r.label} className="rounded-xl bg-slate-50 p-3">
          <dt className="text-xs text-slate-500">{r.label}</dt>
          <dd className="mt-0.5 text-[15px] font-extrabold tabular-nums text-slate-900">{r.value}</dd>
          {r.sub && <dd className="text-xs text-slate-500">{r.sub}</dd>}
        </div>
      ))}
    </dl>
  );
}
function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm tabular-nums">
        <thead><tr className="border-b border-slate-200 text-xs text-slate-500">{head.map((h, i) => <th key={h} className={`whitespace-nowrap px-1.5 py-2 font-semibold ${i ? "text-right" : "text-left"}`}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i} className="border-b border-slate-100 last:border-0">{r.map((c, j) => <td key={j} className={`px-1.5 py-2 text-slate-800 ${j ? "whitespace-nowrap text-right" : "break-keep text-left font-semibold"}`}>{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}
function Choice<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}
          className={`min-h-9 rounded-lg border px-3 text-xs font-bold ${value === o.value ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white text-slate-700"}`}>{o.label}</button>
      ))}
    </div>
  );
}
function NumberField({ label, unit = "만원", value, onChange, hint }: { label: string; unit?: string; value: string; onChange: (v: string) => void; hint?: string }) {
  return (
    <label className="block text-xs font-semibold text-slate-600">{label}
      <span className="mt-1 flex items-center rounded-lg border border-slate-300 bg-white px-3">
        <input inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value.replace(/[^\d.]/g, "").slice(0, 9))} className="min-h-10 w-full min-w-0 bg-transparent text-base font-bold text-slate-900 outline-none" />
        <span className="shrink-0 text-slate-500">{unit}</span>
      </span>
      {hint && <span className="mt-1 block font-normal text-slate-500">{hint}</span>}
    </label>
  );
}

/** 주소에서 한 번 받아 오는 자료. undefined 는 받는 중, null 은 받지 못함 */
function useJson<T>(url: string | null) {
  const [state, setState] = useState<{ url: string; data: T | null } | null>(null);
  useEffect(() => {
    if (!url) return;
    let live = true;
    fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((data) => { if (live) setState({ url, data }); });
    return () => { live = false; };
  }, [url]);
  return !url ? null : state?.url === url ? state.data : undefined;
}

/** 면적을 고르는 세 리포트(실거래 흐름·전세가율·시세 비교)가 함께 쓴다 */
function useArea({ apt, trades, rents }: Data) {
  const sales = useMemo(() => validTrades(trades), [trades]), jeonse = useMemo(() => jeonseOnly(rents), [rents]);
  const options = useMemo(() => areaOptions(sales, jeonse, apt.area_sqm), [sales, jeonse, apt.area_sqm]);
  const [picked, setPicked] = useState<number | null>(null);
  const area = picked ?? options[0]?.area ?? 0;
  const picker = options.length > 1 && <Choice label="전용면적" value={area} onChange={setPicked} options={options.slice(0, 8).map((o) => ({ value: o.area, label: `전용 ${o.area}㎡` }))} />;
  return { sales, jeonse, area, picker };
}

function PriceHistory(data: Data) {
  const { sales, area, picker } = useArea(data);
  const h = useMemo(() => priceHistory(sales, area), [sales, area]);
  if (!h) return <Empty>신고된 매매 거래가 없습니다.</Empty>;
  const top = Math.max(...h.years.map((y) => y.max));
  return (
    <>
      {picker}
      <Block title={`전용 ${area}㎡ 매매 기록`} note={`${dateOf(h.first)} ~ ${dateOf(h.latest)} 신고된 ${h.count.toLocaleString()}건 기준. 이보다 이전 거래는 저장돼 있지 않을 수 있습니다.`}>
        <Facts rows={[
          { label: "가장 최근 거래", value: won(h.latest.dealAmount), sub: `${dateOf(h.latest)} · ${h.latest.floor ?? "-"}층` },
          { label: "기간 최고가", value: won(h.high.dealAmount), sub: `${dateOf(h.high)} · ${h.high.floor ?? "-"}층` },
          { label: "기간 최저가", value: won(h.low.dealAmount), sub: `${dateOf(h.low)} · ${h.low.floor ?? "-"}층` },
          { label: "최고가와 차이", value: <span className={ink(h.fromHigh)}>{signed(h.fromHigh)}</span>, sub: `최저가보다 ${signed(h.fromLow)}` },
        ]} />
      </Block>
      <Block title="연도별 거래" note="막대는 그해 최저가부터 최고가까지, 가운데 선은 평균입니다.">
        <ul className="space-y-2">
          {h.years.slice().reverse().map((y) => (
            <li key={y.year} className="grid grid-cols-[2.6rem_1fr] items-center gap-2 text-sm sm:grid-cols-[2.6rem_1fr_15rem]">
              <b className="tabular-nums">{y.year}</b>
              <span className="relative h-3 rounded bg-slate-100" aria-hidden="true">
                <span className="absolute inset-y-0 min-w-1 rounded bg-blue-300" style={{ left: `${(y.min / top) * 100}%`, right: `${100 - (y.max / top) * 100}%` }} />
                <span className="absolute -inset-y-0.5 w-0.5 bg-slate-900" style={{ left: `${Math.min((y.average / top) * 100, 99.5)}%` }} />
              </span>
              <span className="col-start-2 text-xs tabular-nums text-slate-600 sm:col-start-3 sm:text-right">평균 <b className="text-slate-900">{won(y.average)}</b> · {y.count}건</span>
            </li>
          ))}
        </ul>
      </Block>
    </>
  );
}

function GapReport(data: Data) {
  const { sales, jeonse, area, picker } = useArea(data);
  const g = useMemo(() => jeonseGap(sales, jeonse, area), [sales, jeonse, area]);
  return (
    <>
      {picker}
      <Block title={area ? `전용 ${area}㎡ 최근 1년` : "최근 1년"} note="최근 1년에 신고된 매매와 전세(월세 없는 계약)의 평균입니다.">
        {g.ratio === null ? <Empty>최근 1년에 {g.sale.count ? "전세" : "매매"} 거래가 없어 전세가율을 계산할 수 없습니다.</Empty> : (
          <Facts rows={[
            { label: "매매 평균", value: won(g.sale.average!), sub: `${g.sale.count}건` },
            { label: "전세 평균", value: won(g.rent.average!), sub: `${g.rent.count}건` },
            { label: "전세가율", value: `${g.ratio}%` },
            { label: "매매와 전세 차이", value: g.gap! > 0 ? won(g.gap!) : "전세가 더 높음" },
          ]} />
        )}
        {g.ratio !== null && <p className="mt-3 text-sm leading-relaxed text-slate-700">{g.ratio < 100
          ? <>매매가가 지금보다 <b>{(100 - g.ratio).toFixed(1)}%</b> 넘게 내리면 집값이 전세 보증금보다 낮아집니다.</>
          : <>전세 평균이 매매 평균보다 높습니다. 집을 팔아도 보증금을 다 돌려주지 못할 수 있는 상태입니다.</>}</p>}
      </Block>
      <Block title="2년 전 전세와 비교" note="전세 계약은 보통 2년이라, 2년 전 계약이 끝날 때 새 보증금과 얼마나 차이 나는지 보여 줍니다.">
        {g.depositChange === null ? <Empty>비교할 전세 거래가 부족합니다.</Empty> : (
          <p className="text-sm leading-relaxed text-slate-700">2~3년 전 평균 {won(g.before.average!)}({g.before.count}건) → 최근 1년 {won(g.rent.average!)}. {g.depositChange < 0
            ? <>새 보증금이 <b className="text-blue-700">{won(-g.depositChange)}</b> 낮아, 집주인이 그만큼을 더 마련해 돌려줘야 합니다.</>
            : g.depositChange > 0 ? <>새 보증금이 <b className="text-rose-700">{won(g.depositChange)}</b> 높습니다.</> : "차이가 없습니다."}</p>
        )}
      </Block>
      {g.years.length > 0 && <Block title="연도별 전세가율"><Table head={["연도", "매매 평균", "전세 평균", "전세가율"]} rows={g.years.slice().reverse().map((y) => [y.year, won(y.sale), won(y.rent), `${y.ratio}%`])} /></Block>}
    </>
  );
}

function PriceComparison(data: Data) {
  const { apt } = data;
  const { sales, area, picker } = useArea(data);
  const p = useMemo(() => pricePosition(sales, area), [sales, area]);
  const file = useJson<RegionPriceFile>(apt.region ? `/api/region-price?scope=${encodeURIComponent(apt.region)}` : null);
  const band = bandOf(area || Number(apt.area_sqm) || 84);
  const dong = dongOf(String(apt.district || apt.umd_nm || ""));
  const mine = file?.apts[apt.id]?.stats[band];
  const rows = file && mine ? ([[`${dong} 평균`, file.dongs[dong]?.[band]], [`${file.sigungu} 평균`, file.sigunguStats[band]], [`${file.sido} 평균`, file.sidoStats[band]]] as [string, PriceStat | undefined][]).filter((r): r is [string, PriceStat] => Boolean(r[1])) : [];
  const near = file ? Object.entries(file.apts).filter(([, a]) => a.dong === dong && a.stats[band]).map(([id, a]) => ({ id, name: a.name, stat: a.stats[band]! })).sort((a, b) => b.stat.price - a.stat.price) : [];
  const rank = near.findIndex((a) => a.id === apt.id);
  const shown = near.length <= 10 ? near : near.slice(Math.max(0, Math.min(rank - 4, near.length - 10))).slice(0, 10);
  return (
    <>
      {picker}
      <Block title="이 단지의 지난 가격과 비교" note={`${area ? `전용 ${area}㎡, ` : ""}6개월씩 묶은 매매 평균입니다.`}>
        {!p ? <Empty>최근 6개월에 신고된 매매가 없습니다.</Empty> : <Table head={["시기", "평균 매매가", "거래", "지금과 차이"]} rows={[
          ["최근 6개월", won(p.recent.average!), `${p.recent.count}건`, "-"],
          ...p.past.map((x) => [x.label, x.average ? won(x.average) : "거래 없음", `${x.count}건`, x.change === null ? "-" : <span key="c" className={ink(x.change)}>{signed(x.change)}</span>]),
        ]} />}
      </Block>
      <Block title="주변 평당가와 비교" note="비슷한 평형대의 공급면적 3.3㎡당 매매가입니다.">
        {file === undefined ? <Empty>불러오는 중입니다.</Empty> : !mine ? <Empty>이 평형대는 최근 거래가 부족해 비교할 수 없습니다.</Empty> : <Table head={["비교 대상", "평당가", "이 단지와 차이"]} rows={[
          ["이 단지", `${mine.price.toLocaleString()}만원`, "-"],
          ...rows.map(([label, s]) => { const d = Math.round((mine.price / s.price - 1) * 1000) / 10; return [label, `${s.price.toLocaleString()}만원`, <span key="d" className={ink(d)}>{d === 0 ? "같음" : `이 단지가 ${Math.abs(d)}% ${d > 0 ? "높음" : "낮음"}`}</span>]; }),
        ]} />}
      </Block>
      {rank >= 0 && near.length > 1 && (
        <Block title={`${dong} 단지 ${near.length}곳 중 ${rank + 1}번째`} note="평당가가 높은 순서입니다. 연식·세대수·역 거리 차이는 반영하지 않은 가격 그대로입니다.">
          <Table head={["단지", "평당가"]} rows={shown.map((a) => [a.id === apt.id ? <span key="n" className="text-indigo-700">{a.name} (이 단지)</span> : <Link key="n" prefetch={false} href={`/apt/${a.id}`}>{a.name}</Link>, `${a.stat.price.toLocaleString()}만원`])} />
        </Block>
      )}
    </>
  );
}

function Supply({ apt }: Data) {
  const data = useJson<SupplyVolumeResponse>(`/api/supply-volume?aptId=${encodeURIComponent(apt.id)}`);
  const [radius, setRadius] = useState(3000);
  if (data === undefined) return <Empty>불러오는 중입니다.</Empty>;
  if (!data) return <Empty>입주 예정 자료를 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.</Empty>;
  const units = data.units.filter((u) => u.distanceM <= radius), sum = (r: number) => data.units.filter((u) => u.distanceM <= r).reduce((a, u) => a + u.totalUnits, 0);
  const yearOf = (u: { expectedMoveIn: string }) => u.expectedMoveIn.slice(0, 4) || "시기 미정";
  const years = [...new Set(units.map(yearOf))].sort().map((year) => [year, units.filter((u) => yearOf(u) === year)] as const);
  return (
    <>
      <Facts rows={[1000, 3000, 5000].map((r) => ({ label: `${r / 1000}km 안`, value: `${sum(r).toLocaleString()}세대` })).concat(apt.household_count ? [{ label: "이 단지", value: `${apt.household_count.toLocaleString()}세대` }] : [])} />
      <Choice label="거리" value={radius} onChange={setRadius} options={[1000, 3000, 5000].map((r) => ({ value: r, label: `${r / 1000}km` }))} />
      {!units.length ? <Empty>{radius / 1000}km 안에 확인된 입주 예정 단지가 없습니다.</Empty> : years.map(([year, list]) => (
        <Block key={year} title={year === "시기 미정" ? "입주 시기 미정" : `${year}년`} note={`${list.reduce((a, u) => a + u.totalUnits, 0).toLocaleString()}세대${year === "시기 미정" ? " · 정비사업 등 아직 입주 시기가 공고되지 않은 곳" : ""}`}>
          <Table head={["단지", "세대수", "입주", "거리"]} rows={list.map((u) => [u.name, u.totalUnits ? u.totalUnits.toLocaleString() : u.remndrUnits ? `잔여 ${u.remndrUnits.toLocaleString()}` : "미정", u.expectedMoveIn ? u.expectedMoveIn.replace("-", ".") : "미정", meters(u.distanceM)])} />
        </Block>
      ))}
    </>
  );
}

function Contribution({ apt }: Data) {
  const nearby = useJson<NearbyRedevelopmentResponse>(`/api/redevelopment/nearby?aptId=${encodeURIComponent(apt.id)}&radius=1000`);
  const [v, setV] = useState({ rate: "", income: "", cost: "", assets: "", mine: "", price: "" });
  const field = (key: keyof typeof v) => ({ value: v[key], onChange: (x: string) => setV((s) => ({ ...s, [key]: x })) });
  const n = (key: keyof typeof v) => Number(v[key]) || 0;
  const base = { income: n("income") * 10000, cost: n("cost") * 10000, assets: n("assets") * 10000, rate: n("rate"), mine: n("mine"), price: n("price") };
  const r = contribution(base);
  return (
    <>
      <Block title="1km 안 정비사업" note="정부·지자체 자료의 진행 단계입니다.">
        {nearby === undefined ? <Empty>불러오는 중입니다.</Empty> : !nearby ? <Empty>주변 정비사업을 불러오지 못했습니다.</Empty> : !nearby.zones.length ? <Empty>1km 안에 확인된 정비사업이 없습니다.</Empty>
          : <Table head={["구역", "종류", "단계", "거리"]} rows={nearby.zones.slice().sort((a, b) => a.distanceM - b.distanceM).slice(0, 12).map((z) => [<>{z.name}{z.includesTargetApt && <span className="ml-1 text-xs text-indigo-700">이 단지 포함</span>}</>, z.type, z.stage, meters(z.distanceM)])} />}
      </Block>
      <Block title="분담금 계산" note="비례율과 감정가는 조합이 알려 주는 값입니다. 관리처분계획서나 분양신청 안내문의 숫자를 넣으세요. 미리 채운 추정값은 없습니다.">
        <div className="grid gap-3 sm:grid-cols-3">
          <NumberField label="내 집 감정가(종전자산)" {...field("mine")} />
          <NumberField label="새 아파트 조합원 분양가" {...field("price")} />
          <NumberField label="비례율" unit="%" {...field("rate")} hint="모르면 아래 세 칸을 넣으세요" />
          <NumberField label="총수입(분양 수입)" unit="억원" {...field("income")} />
          <NumberField label="총사업비" unit="억원" {...field("cost")} />
          <NumberField label="종전자산 총액" unit="억원" {...field("assets")} />
        </div>
        {r ? <div className="mt-4"><Facts rows={[
          { label: "비례율", value: `${r.rate}%` },
          { label: "권리가액", value: r.right === null ? "감정가 필요" : won(r.right), sub: "감정가 × 비례율" },
          { label: r.pay !== null && r.pay < 0 ? "돌려받을 돈" : "내야 할 분담금", value: r.pay === null ? "분양가 필요" : r.pay === 0 ? "0원" : won(Math.abs(r.pay)), sub: "조합원 분양가 - 권리가액" },
        ]} />
          {r.pay !== null && r.right !== null && <div className="mt-3"><Table head={["비례율이 바뀌면", "권리가액", "분담금"]} rows={[-10, -5, 5, 10].map((d) => { const x = contribution({ ...base, rate: r.rate + d })!; return [`${signed(d, "%p")} (${Math.round((r.rate + d) * 100) / 100}%)`, won(x.right!), x.pay! < 0 ? `환급 ${won(-x.pay!)}` : won(x.pay!)]; })} /></div>}
        </div> : <p className="mt-4 text-sm text-slate-600">비례율을 넣거나 총수입·총사업비·종전자산 총액을 모두 넣으면 계산합니다.</p>}
      </Block>
    </>
  );
}

function PlaceList({ rows, none }: { rows?: Place[] | null; none: string }) {
  if (!rows) return <Empty>자료를 불러오지 못했습니다.</Empty>;
  if (!rows.length) return <Empty>{none}</Empty>;
  return <Table head={["이름", "거리", "걸어서"]} rows={rows.map((p) => [p.name, meters(p.distanceMeters), p.walkMinutes ? `${p.walkMinutes}분` : "-"])} />;
}
function Schools({ infra, loading }: Data) {
  if (!infra) return <Empty>{loading ? "불러오는 중입니다." : "주변 학교 자료를 불러오지 못했습니다."}</Empty>;
  const of = (type: string) => (infra.schoolLookupFailed ? null : (infra.schools || []).filter((s) => s.type === type));
  return (
    <>
      {["초등학교", "중학교", "고등학교"].map((t) => <Block key={t} title={t}><PlaceList rows={of(t)} none={`가까운 거리에 ${t}가 없습니다.`} /></Block>)}
      {["유치원", "어린이집"].map((t) => <Block key={t} title={t}><PlaceList rows={infra.childcare?.[t]} none={`가까운 거리에 ${t}이 없습니다.`} /></Block>)}
      <Block title="배정 학교·학업 자료 확인하기">
        <p className="text-sm leading-relaxed text-slate-700">가까운 학교가 배정 학교와 다를 수 있습니다. 통학구역은 <a className="font-bold text-blue-700 underline" href="https://schoolzone.emac.kr" target="_blank" rel="noopener noreferrer">학구도안내서비스</a>, 학생 수·진학 현황은 <a className="font-bold text-blue-700 underline" href="https://www.schoolinfo.go.kr" target="_blank" rel="noopener noreferrer">학교알리미</a>의 공시 자료에서 확인하세요.</p>
      </Block>
    </>
  );
}
function Location({ infra, loading }: Data) {
  if (!infra) return <Empty>{loading ? "불러오는 중입니다." : "주변 시설 자료를 불러오지 못했습니다."}</Empty>;
  const by = (c: string) => (infra.conveniences || []).filter((x) => x.category === c);
  const groups: [string, Place[] | undefined | null][] = [["지하철역", infra.subways], ["초등학교", infra.schoolLookupFailed ? null : infra.schools?.filter((s) => s.type === "초등학교")], ["공원", infra.parks?.filter((p) => !/화장실|쉼터|휴게소|주차장|매점|관리사무소/.test(p.name))], ["마트·쇼핑", by("마트/쇼핑")], ["병원·의료", by("병원/의료")]];
  return (
    <>
      <Block title="가장 가까운 곳" note="직선 거리와 그 거리로 어림한 걷는 시간입니다. 실제 길은 더 멀 수 있습니다.">
        <Table head={["시설", "이름", "거리", "걸어서"]} rows={groups.map(([label, rows]) => { const p = rows?.slice().sort((a, b) => a.distanceMeters - b.distanceMeters)[0]; return [label, p ? <span key="n" className="whitespace-normal break-keep">{p.name}</span> : rows ? "주변에 없음" : "자료 없음", p ? meters(p.distanceMeters) : "-", p?.walkMinutes ? `${p.walkMinutes}분` : "-"]; })} />
      </Block>
      {groups.filter(([, rows]) => (rows?.length || 0) > 1).map(([label, rows]) => <Block key={label} title={`${label} ${rows!.length}곳`}><PlaceList rows={rows} none="" /></Block>)}
    </>
  );
}

function Taxes(data: Data) {
  const { sales, area } = useArea(data);
  const recent = useMemo(() => average(sales.filter((t) => areaKey(t) === area).sort((a, b) => dateOf(b).localeCompare(dateOf(a))).slice(0, 5).map((t) => Number(t.dealAmount))), [sales, area]);
  const [form, setForm] = useState<{ price?: string; official?: string; gain: string }>({ gain: "" });
  const [houses, setHouses] = useState<HouseCount>(1), [regulated, setRegulated] = useState(0), [years, setYears] = useState(5);
  const priceText = form.price ?? (recent ? String(recent) : ""), price = Number(priceText) || 0;
  const guess = Math.round(price * CURRENT_TAX_POLICY.officialPriceRealizationRate);
  const official = Number(form.official ?? guess) || 0, gain = Number(form.gain) || 0;
  const size = area || Number(data.apt.area_sqm) || 84;
  const rows = ([1, 2, 3] as HouseCount[]).map((h) => ({ h, a: acquisitionTax({ price, areaSqm: size, houses: h, regulated: !!regulated }), k: holdingTax(official, h), g: capitalGainsTax({ price, houses: h, regulated: !!regulated, years, gain }) }));
  const now = rows[houses - 1], expired = checkTaxPolicyExpiration();
  return (
    <>
      <p className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm leading-relaxed text-amber-950">{expired.isExpired ? <><b>{expired.policyYear}년 세법으로 계산한 값입니다.</b> 이후 바뀐 종합부동산세와 장기보유특별공제는 아직 반영되지 않았습니다.</> : <><b>2026년 세법 기준입니다.</b> 2027년부터 종합부동산세와 1주택 장기보유특별공제가 바뀔 예정이라 내년 세금은 이 값과 다릅니다.</>}</p>
      <Block title="조건" note={recent ? `매매가는 전용 ${area}㎡ 최근 거래 ${Math.min(5, sales.filter((t) => areaKey(t) === area).length)}건 평균을 넣어 두었습니다. 바꿔도 됩니다.` : "매매 거래가 없어 매매가를 직접 넣어야 합니다."}>
        <div className="grid gap-3 sm:grid-cols-3">
          <NumberField label="매매가" value={priceText} onChange={(x) => setForm((s) => ({ ...s, price: x }))} />
          <NumberField label="공시가격" value={form.official ?? (guess ? String(guess) : "")} onChange={(x) => setForm((s) => ({ ...s, official: x }))} hint="매매가의 69%로 어림한 값. 실제 공시가격으로 바꾸세요" />
          <NumberField label="예상 양도차익" value={form.gain} onChange={(x) => setForm((s) => ({ ...s, gain: x }))} hint="판 값 - 산 값 - 비용" />
        </div>
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-3">
          <Choice label="주택 수" value={houses} onChange={setHouses} options={[{ value: 1, label: "1주택" }, { value: 2, label: "2주택" }, { value: 3, label: "3주택 이상" }]} />
          <Choice label="지역" value={regulated} onChange={setRegulated} options={[{ value: 0, label: "비조정지역" }, { value: 1, label: "조정대상지역" }]} />
          <Choice label="보유 기간" value={years} onChange={setYears} options={[1, 2, 5, 10, 15].map((y) => ({ value: y, label: `${y}년` }))} />
        </div>
      </Block>
      {price <= 0 ? <Empty>매매가를 넣으면 계산합니다.</Empty> : <>
        <Block title={`${houses === 3 ? "3주택 이상" : `${houses}주택`} 예상 세금`}>
          <Facts rows={[
            { label: "취득세 (살 때)", value: won(now.a.total), sub: `매매가의 ${now.a.rate}%` },
            { label: "재산세 (해마다)", value: won(now.k.property) },
            { label: "종합부동산세 (해마다)", value: now.k.comprehensive ? won(now.k.comprehensive) : "없음" },
            { label: "양도세 (팔 때)", value: gain ? (now.g.tax ? won(now.g.tax) : "없음") : "차익 입력", sub: gain ? now.g.note : undefined },
          ]} />
        </Block>
        <Block title="주택 수에 따른 차이"><Table head={["", "취득세", "보유세(1년)", "양도세"]} rows={rows.map(({ h, a, k, g }) => [h === 3 ? "3주택+" : `${h}주택`, won(a.total), won(k.total), gain ? (g.tax ? won(g.tax) : "없음") : "-"])} /></Block>
      </>}
      <p className="text-xs leading-relaxed text-slate-500">이 집 한 채의 공시가격만 넣어 계산합니다. 다른 집의 공시가격, 부부 공동명의, 고령·장기보유 세액공제, 생애최초 감면, 세부담 상한, 일시적 2주택은 반영하지 않습니다. 1주택은 보유 기간 내내 거주한 것으로 봅니다. 신고 전에는 세무사나 홈택스에서 확인하세요.</p>
    </>
  );
}

const REPORTS: Record<string, { body: (d: Data) => ReactNode; source: string; needs?: "deals" }> = {
  location_score: { body: Location, source: "카카오 지도 주변 시설" },
  price_trend_20y: { body: PriceHistory, source: "국토교통부 실거래가", needs: "deals" },
  supply_1km: { body: Supply, source: "한국부동산원 청약홈 · 정비사업 계획" },
  redevelopment_sim: { body: Contribution, source: "국토교통부·지자체 정비사업 자료 · 직접 입력한 값" },
  school_district_detail: { body: Schools, source: "카카오 지도·교육 시설 자료" },
  gap_investment_risk: { body: GapReport, source: "국토교통부 실거래가·전월세 신고", needs: "deals" },
  holding_tax_calculator: { body: Taxes, source: "2026년 지방세법·종합부동산세법·소득세법", needs: "deals" },
  fair_value_model: { body: PriceComparison, source: "국토교통부 실거래가", needs: "deals" },
};

export default function ProReportModal({ id, onClose, ...data }: Omit<Data, "loading"> & { id: string; dealsLoading: boolean; infraLoading: boolean; onClose: () => void }) {
  const section = REPORT_SECTIONS.find((s) => s.id === id)!, report = REPORTS[id], Body = report.body;
  const { dealsLoading, infraLoading, ...rest } = data;
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", key);
    return () => { document.body.style.overflow = before; window.removeEventListener("keydown", key); };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[9999] flex items-end justify-center bg-slate-950/60 sm:items-center sm:p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-labelledby="pro-report-title" data-pro-report-print-root="true" onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl bg-slate-50 text-slate-900 shadow-2xl sm:rounded-3xl">
        <header className="flex items-start justify-between gap-3 bg-slate-900 px-5 py-4 text-white">
          <div className="min-w-0"><p className="truncate text-xs text-slate-300">{data.apt.name}</p><h3 id="pro-report-title" className="break-keep text-lg font-extrabold">{section.title}</h3></div>
          <div className="flex shrink-0 items-center gap-2"><ReportPrintButton /><button type="button" onClick={onClose} aria-label="닫기" className="pro-report-print-control h-9 w-9 rounded-xl bg-slate-800 text-lg">×</button></div>
        </header>
        <div className="space-y-3 overflow-y-auto p-4 pb-8 sm:p-5">
          {report.needs && dealsLoading ? <Empty>거래 기록을 불러오는 중입니다.</Empty> : <Body {...rest} loading={infraLoading} />}
          <p className="pt-1 text-xs text-slate-500">자료: {report.source}. 참고용이며 매수·매도를 권하지 않습니다.</p>
        </div>
      </div>
    </div>
  );
}
