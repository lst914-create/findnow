"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { BANDS, BAND_LABELS, CHANGE_MONTHS, bandOf, dongOf, sigunguOf, type Band, type BandStats, type PriceStat, type RegionPriceFile } from "@/lib/regionPrice";
import { SIDO_LIST } from "@/lib/regionData";

const PERIOD_LABELS = ["3개월", "6개월", "1년", "3년"];
const LIST_SIZE = 10;
const man = (n: number) => `${n.toLocaleString("ko-KR")}만원`;
const percent = (n: number) => `${n > 0 ? "+" : ""}${n.toFixed(2)}%`;
const changeInk = (n: number) => (n > 0 ? "text-rose-700" : n < 0 ? "text-blue-700" : "text-slate-600");

type Bar = { key: string; label: string; mine?: boolean; stat?: PriceStat };

/** 평당가 막대. 0에서 시작하고, 이 아파트만 진하게 칠한다. */
function PriceBars({ bars }: { bars: Bar[] }) {
  const max = Math.max(...bars.map((b) => b.stat?.price || 0), 1);
  return (
    <ul className="flex items-stretch gap-2" aria-label="평당가 비교">
      {bars.map(({ key, label, mine, stat }) => (
        <li key={key} className="flex min-w-0 flex-1 flex-col items-center">
          <div className="flex h-44 w-full flex-col items-center justify-end border-b border-slate-300">
            {stat ? (
              <>
                <span className={`mb-1.5 whitespace-nowrap text-xs font-extrabold sm:text-sm ${mine ? "text-slate-900" : "text-slate-600"}`}>{man(stat.price)}</span>
                <span className={`w-11 rounded-t ${mine ? "bg-indigo-600" : "bg-indigo-200"}`} style={{ height: `${(stat.price / max) * 78}%` }} />
              </>
            ) : <span className="mb-2 text-xs text-slate-500">거래 부족</span>}
          </div>
          <span className={`mt-2 break-keep text-center text-xs sm:text-sm ${mine ? "font-extrabold text-slate-900" : "font-semibold text-slate-600"}`}>{label}</span>
          {stat && <span className="text-[11px] text-slate-500">{stat.count.toLocaleString()}건{stat.months === 12 && " · 1년"}</span>}
        </li>
      ))}
    </ul>
  );
}

/** 변동률 막대. 오르면 기준선 위(빨강), 내리면 아래(파랑). 높이는 네 막대가 같은 눈금을 쓴다. */
function ChangeBars({ bars, period }: { bars: Bar[]; period: number }) {
  const values = bars.map((b) => b.stat?.change[period] ?? null);
  const up = Math.max(0, ...values.map((v) => v ?? 0)), down = Math.max(0, ...values.map((v) => -(v ?? 0)));
  const unit = 112 / Math.max(up + down, 0.1);
  return (
    <ul className="flex items-stretch gap-2" aria-label={`최근 ${PERIOD_LABELS[period]} 변동률 비교`}>
      {bars.map(({ key, label, mine }, i) => {
        const v = values[i];
        return (
          <li key={key} className="flex min-w-0 flex-1 flex-col items-center">
            <div className="flex w-full flex-col items-center justify-end border-b border-slate-300" style={{ height: up * unit + 28 }}>
              {v === null ? <span className="mb-2 text-xs text-slate-500">거래 부족</span> : v >= 0 && (
                <>
                  <span className={`mb-1.5 whitespace-nowrap text-xs font-extrabold sm:text-sm ${changeInk(v)}`}>{percent(v)}</span>
                  <span className={`w-11 rounded-t ${mine ? "bg-rose-600" : "bg-rose-200"}`} style={{ height: v * unit }} />
                </>
              )}
            </div>
            <div className="flex w-full flex-col items-center" style={{ height: down > 0 ? down * unit + 28 : 0 }}>
              {v !== null && v < 0 && (
                <>
                  <span className={`w-11 rounded-b ${mine ? "bg-blue-600" : "bg-blue-200"}`} style={{ height: -v * unit }} />
                  <span className={`mt-1.5 whitespace-nowrap text-xs font-extrabold sm:text-sm ${changeInk(v)}`}>{percent(v)}</span>
                </>
              )}
            </div>
            <span className={`mt-2 break-keep text-center text-xs sm:text-sm ${mine ? "font-extrabold text-slate-900" : "font-semibold text-slate-600"}`}>{label}</span>
          </li>
        );
      })}
    </ul>
  );
}

type ListRow = { key: string; name: string; href?: string; mine: boolean; stat: PriceStat };

/** 동별·단지별 평당가를 비싼 순으로 펼쳐 본다 */
function PriceList({ title, nameHead, rows }: { title: string; nameHead: string; rows: ListRow[] }) {
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  const mineAt = rows.findIndex((r) => r.mine);
  const ranked = rows.map((row, i) => ({ ...row, rank: i + 1 }));
  // 접힌 목록에도 이 아파트(동)는 순위와 함께 보여 준다
  const shown = all ? ranked : ranked.filter((r, i) => i < LIST_SIZE || i === mineAt);
  return (
    <div className="border-t border-slate-100">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex w-full items-center justify-between py-4 text-left text-sm font-bold text-slate-800">
        {title}<span aria-hidden className={`text-slate-400 transition-transform ${open ? "rotate-90" : ""}`}>›</span>
      </button>
      {open && (rows.length ? (
        <div className="pb-4">
          <table className="w-full table-fixed text-sm">
            <thead><tr className="border-b border-slate-200 text-xs text-slate-500">
              <th scope="col" className="w-8 whitespace-nowrap py-2 text-left font-semibold">순위</th><th scope="col" className="py-2 text-left font-semibold">{nameHead}</th>
              <th scope="col" className="w-16 py-2 text-right font-semibold">평당가</th><th scope="col" className="w-[4.25rem] py-2 text-right font-semibold">1년 변동</th>
            </tr></thead>
            <tbody>
              {shown.map((r) => {
                const change = r.stat.change[2];
                return (
                  <tr key={r.key} className={`border-b border-slate-100 ${r.mine ? "bg-indigo-50 font-extrabold" : ""}`}>
                    <td className="py-2.5 pl-1 tabular-nums text-slate-500">{r.rank}</td>
                    <td className="break-keep py-2.5 pr-1 text-slate-900 [overflow-wrap:anywhere]">{r.href && !r.mine ? <Link href={r.href} prefetch={false} className="hover:underline">{r.name}</Link> : r.name}</td>
                    <td className="whitespace-nowrap py-2.5 text-right tabular-nums text-slate-900">{r.stat.price.toLocaleString("ko-KR")}만</td>
                    <td className={`whitespace-nowrap py-2.5 pr-1 text-right tabular-nums ${change === null ? "text-slate-400" : changeInk(change)}`}>{change === null ? "–" : percent(change)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {ranked.length > shown.length && <button type="button" onClick={() => setAll(true)} className="mt-3 w-full rounded-xl bg-slate-100 py-2.5 text-sm font-bold text-slate-700">{ranked.length}곳 모두 보기</button>}
        </div>
      ) : <p className="pb-4 text-sm text-slate-500">이 평형대는 최근 1년 거래가 부족해요.</p>)}
    </div>
  );
}

/** 지역 평당가 비교: 이 아파트 · 동 · 시·군·구 · 시·도 */
export default function RegionPriceSection({ aptId, region, district, areaSqm }: { aptId: string; region: string; district?: string; areaSqm?: number }) {
  const scope = sigunguOf(region);
  const [loaded, setLoaded] = useState<{ scope: string; data: RegionPriceFile } | null>(null);
  const [tab, setTab] = useState<"price" | "change">("price");
  const [period, setPeriod] = useState(0);
  const [chosen, setChosen] = useState<Band | null>(null);
  const [help, setHelp] = useState(false);

  useEffect(() => {
    if (!scope) return;
    let alive = true;
    fetch(`/api/region-price?scope=${encodeURIComponent(scope)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: RegionPriceFile | null) => { if (alive && data) setLoaded({ scope, data }); }, () => undefined);
    return () => { alive = false; };
  }, [scope]);

  const data = loaded?.scope === scope ? loaded.data : null;
  const mine = data?.apts[aptId];
  const dong = mine?.dong || dongOf(district);
  const bands = useMemo(() => (data ? BANDS.filter((b) => mine?.stats[b] || data.dongs[dong]?.[b] || data.sigunguStats[b]) : []), [data, mine, dong]);
  // 이 지역 자료가 없으면 빈 칸을 보여 주지 않는다
  if (!data || !bands.length) return null;

  const main = areaSqm ? bandOf(areaSqm) : 30;
  const traded = BANDS.filter((b) => mine?.stats[b]).sort((a, b) => mine!.stats[b]!.count - mine!.stats[a]!.count)[0];
  const band = chosen ?? (mine?.stats[main] ? main : traded ?? (bands.includes(main) ? main : bands[0]));
  const at = (stats?: BandStats) => stats?.[band];
  const sigunguName = data.sigungu.split(" ")[1];
  const sidoName = SIDO_LIST.find((s) => s.code === data.sido)?.fullName || data.sido;
  const bars: Bar[] = [
    { key: "apt", label: "이 아파트", mine: true, stat: at(mine?.stats) },
    { key: "dong", label: dong, stat: at(data.dongs[dong]) },
    { key: "sigungu", label: sigunguName, stat: at(data.sigunguStats) },
    // 세종은 시·군·구와 시·도가 같다
    ...(data.sido === "세종" ? [] : [{ key: "sido", label: sidoName, stat: at(data.sidoStats) }]),
  ];
  const byPrice = (a: ListRow, b: ListRow) => b.stat.price - a.stat.price;
  const dongRows = Object.entries(data.dongs).flatMap(([name, stats]): ListRow[] => (stats[band] ? [{ key: name, name, mine: name === dong, stat: stats[band] }] : [])).sort(byPrice);
  const aptRows = Object.entries(data.apts).flatMap(([id, a]): ListRow[] => (a.dong === dong && a.stats[band] ? [{ key: id, name: a.name, href: `/apt/${encodeURIComponent(id)}`, mine: id === aptId, stat: a.stats[band] }] : [])).sort(byPrice);
  const [, month, day] = data.today.split("-").map(Number);

  return (
    <section aria-label="지역 평당가 비교" className="rounded-3xl border border-slate-200 bg-white px-5 pt-6 shadow-sm sm:px-6">
      <h2 className="flex items-center text-lg font-extrabold text-slate-900">📊 지역 평당가 비교
        <button type="button" aria-label="계산 방법 보기" aria-expanded={help} onClick={() => setHelp((v) => !v)} className="ml-1.5 inline-flex h-5 w-5 items-center justify-center rounded-full border border-slate-300 text-[11px] font-bold text-slate-500">?</button>
      </h2>
      {help && (
        <ul className="mt-3 list-disc space-y-1 break-keep rounded-xl bg-slate-50 py-3 pl-7 pr-3 text-xs leading-5 text-slate-600">
          <li>평당가는 최근 3개월 매매가를 공급평형으로 나눈 값이에요. 거래가 적으면 최근 1년으로 계산하고 ‘1년’이라고 적어요.</li>
          <li>변동률은 같은 단지, 같은 면적끼리 비교해요. 최근 3개월 평균이 그만큼 전의 3개월 평균보다 얼마나 달라졌는지 보여 줘요.</li>
          <li>1층, 취소된 거래, 지나치게 싼 거래, 하루에 몰린 일괄 계약은 뺐어요.</li>
        </ul>
      )}

      <div role="group" aria-label="평형대" className="mt-4 flex flex-wrap gap-1.5">
        {bands.map((b) => <button key={b} type="button" aria-pressed={b === band} onClick={() => setChosen(b)} className={`rounded-full px-3 py-1.5 text-xs font-bold ${b === band ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600"}`}>{BAND_LABELS[b]}</button>)}
      </div>

      <div role="group" aria-label="비교 기준" className="mt-3 flex border-b border-slate-200">
        {([["price", "평당가 비교"], ["change", "변동률 비교"]] as const).map(([key, label]) => (
          <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)} className={`-mb-px flex-1 border-b-2 py-3 text-sm ${tab === key ? "border-slate-900 font-extrabold text-slate-900" : "border-transparent font-semibold text-slate-500"}`}>{label}</button>
        ))}
      </div>

      <div className="py-6">
        {tab === "price" ? <PriceBars bars={bars} /> : (
          <>
            <ChangeBars bars={bars} period={period} />
            <div role="group" aria-label="기간" className="mt-6 flex rounded-xl bg-slate-100 p-1">
              {CHANGE_MONTHS.map((m, i) => <button key={m} type="button" aria-pressed={i === period} onClick={() => setPeriod(i)} className={`flex-1 rounded-lg py-2 text-sm ${i === period ? "bg-white font-extrabold text-indigo-700 shadow-sm" : "font-semibold text-slate-600"}`}>{PERIOD_LABELS[i]}</button>)}
            </div>
          </>
        )}
        <p className="mt-4 text-xs text-slate-500">{month}월 {day}일 집계 · 국토교통부 실거래가</p>
      </div>

      {dongRows.length > 1 && <PriceList key={`g${band}`} title={`${sigunguName} 동네별 평당가`} nameHead="동네" rows={dongRows} />}
      <PriceList key={`d${band}`} title={`${dong} 단지별 평당가`} nameHead="단지" rows={aptRows} />
    </section>
  );
}
