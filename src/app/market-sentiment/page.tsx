import type { Metadata } from "next";
import { RSS_ALTERNATE } from "@/lib/seo";
import Link from "next/link";
import {
  FEATURED_REGION_IDS,
  getMarketSentiment,
  latestValue,
  publishMarketSentiment,
  regionLabel,
  sentimentLabel,
  seriesFor,
  type SentimentDataset,
  type SentimentRegion,
} from "@/lib/marketSentiment";
import RegionNavSelect, { type NavRegion } from "@/components/RegionNavSelect";
import SentimentChart from "./SentimentChart";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const metadata: Metadata = {
  alternates: { canonical: "/market-sentiment", types: RSS_ALTERNATE },
  title: "매수 심리 — 아파트 매매·전세 수급지수 (한국부동산원 주간)",
  description:
    "사려는 사람과 팔려는 사람 중 누가 더 많은지 보여 주는 아파트 매매수급지수와 전세수급지수를 전국·수도권·서울·경기·인천 등 지역별로 2012년부터 매주 확인하세요.",
};

type Kind = "sale" | "jeonse";

const KIND_TEXT: Record<Kind, { name: string; color: string; desc: string }> = {
  sale: {
    name: "매매수급지수",
    color: "#4f46e5",
    desc: "집을 팔려는 사람보다 사려는 사람이 많을수록 지수가 올라갑니다.",
  },
  jeonse: {
    name: "전세수급지수",
    color: "#0d9488",
    desc: "전세를 내놓으려는 사람보다 구하려는 사람이 많을수록 지수가 올라갑니다.",
  },
};

/** 원본의 "서울>강북지역>도심권" 이름을 큰 지역과 세부 권역으로 나눈다. 광주·전남은 원본에서 한 묶음이지만 시·도로 따로 고르게 한다. */
function groupRegions(regions: SentimentRegion[]) {
  const isTop = (r: SentimentRegion) => !r.fullName.includes(">") || r.fullName.startsWith("전남광주>");
  const WIDE = ["전국", "수도권", "지방권"];
  const MORE = /^(\d대광역시|\d개도|전남광주)$/;
  const groupOf = (r: SentimentRegion) => (WIDE.includes(r.fullName) ? "전국·권역" : MORE.test(r.fullName) ? "그 밖의 묶음" : "시·도");
  const tops = regions.filter(isTop).map((region) => ({
    region, group: groupOf(region), subs: regions.filter((r) => !isTop(r) && r.fullName.startsWith(`${region.fullName}>`)),
  }));
  const order = ["전국·권역", "시·도", "그 밖의 묶음"];
  return tops.sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group));
}

async function loadData(): Promise<SentimentDataset | null> {
  const data = await getMarketSentiment();
  if (data) return data;
  // 정기 작업이 아직 한 번도 돌지 않았으면 첫 방문 때 만든다
  try {
    return await publishMarketSentiment();
  } catch (error) {
    console.error("[market-sentiment] first publish failed:", error);
    return null;
  }
}

function fmt(value: number | null) {
  return value == null ? "-" : value.toFixed(1);
}

function Change({ value, prev }: { value: number | null; prev: number | null }) {
  if (value == null || prev == null) return <span className="text-slate-400">-</span>;
  const diff = Math.round((value - prev) * 10) / 10;
  if (diff === 0) return <span className="text-slate-500">보합</span>;
  return <span className={diff > 0 ? "text-rose-600" : "text-blue-600"}>{diff > 0 ? `▲${diff.toFixed(1)}` : `▼${Math.abs(diff).toFixed(1)}`}</span>;
}

export default async function MarketSentimentPage({
  searchParams,
}: {
  searchParams: Promise<{ region?: string; type?: string }>;
}) {
  const params = await searchParams;
  const kind: Kind = params.type === "jeonse" ? "jeonse" : "sale";
  const data = await loadData();

  const header = (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3.5 sm:px-6">
        <Link href="/" className="flex items-center gap-2 text-lg font-black tracking-tight text-slate-900">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-600 text-sm font-black text-white">F</span>
          <span>찾아줘</span>
        </Link>
        <nav aria-label="주요 서비스 이동" className="flex items-center gap-3 text-xs font-semibold text-slate-600 sm:gap-5 sm:text-sm">
          <Link href="/news" className="hover:text-blue-600">부동산뉴스</Link>
          <Link href="/rankings" className="hover:text-blue-600">실거래 순위</Link>
          <Link href="/insights" className="hover:text-blue-600">부동산 가이드</Link>
        </nav>
      </div>
    </header>
  );

  if (!data) {
    return (
      <div className="min-h-screen bg-slate-50">
        {header}
        <main className="mx-auto max-w-5xl px-4 py-16 text-center sm:px-6">
          <h1 className="text-2xl font-black text-slate-900">매수 심리</h1>
          <p className="mt-3 text-sm text-slate-600">수급지수 자료를 불러오지 못했어요. 잠시 뒤 다시 확인해 주세요.</p>
        </main>
      </div>
    );
  }

  const regionId = data.regions.some((r) => r.id === params.region) ? params.region! : "50001";
  const series = seriesFor(data, regionId)!;
  const name = regionLabel(series.region);
  const values = kind === "sale" ? series.sale : series.jeonse;
  const now = latestValue(values);
  const sale = latestValue(series.sale);
  const jeonse = latestValue(series.jeonse);
  const latestDate = data.dates.at(-1) ?? "";
  const featured = FEATURED_REGION_IDS.map((id) => data.regions.find((r) => r.id === id)).filter((r) => r != null);

  const href = (next: { region?: string; type?: Kind }) => {
    const q = new URLSearchParams();
    const r = next.region ?? regionId;
    const t = next.type ?? kind;
    if (r !== "50001") q.set("region", r);
    if (t !== "sale") q.set("type", t);
    const s = q.toString();
    return s ? `/market-sentiment?${s}` : "/market-sentiment";
  };

  const navRegions = groupRegions(data.regions).map(({ region, group, subs }): NavRegion => ({
    value: region.id,
    label: region.fullName === "전남광주" ? "광주·전남" : regionLabel(region),
    group,
    href: href({ region: region.id }),
    subs: subs.map((r) => ({ value: r.id, label: r.fullName.split(">").slice(1).join(" · "), href: href({ region: r.id }) })),
  }));
  const current = navRegions.find((r) => r.value === regionId || r.subs.some((s) => s.value === regionId))!;

  const recent = data.dates
    .map((date, i) => ({ date, sale: series.sale[i], jeonse: series.jeonse[i] }))
    .filter((row) => row.sale != null || row.jeonse != null)
    .slice(-12)
    .reverse();

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {header}
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
        <p className="text-xs font-extrabold tracking-widest text-blue-600">MARKET SENTIMENT</p>
        <div className="mt-1 flex flex-wrap items-end justify-between gap-2">
          <h1 className="text-3xl font-black tracking-tight sm:text-4xl">매수 심리</h1>
          <p className="text-xs font-semibold text-slate-500">※ 출처: 한국부동산원 R-ONE 주간 아파트 수급동향</p>
        </div>
        <p className="mt-2 text-sm text-slate-600 sm:text-base">{KIND_TEXT[kind].desc} 100이 기준이에요.</p>
        <p className="mt-1 text-xs text-slate-500">월요일 기준으로 조사해 그 주 목요일쯤 발표돼요.</p>

        <nav aria-label="지역 선택" className="mt-6">
          <RegionNavSelect key={regionId} regions={navRegions} top={current.value} sub={regionId === current.value ? "" : regionId} topLabel="지역" subLabel="세부 권역" emptySub="세부 권역 없음" />
        </nav>

        <section className="mt-6 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <div className="grid grid-cols-2 gap-2 sm:w-96">
            {(["sale", "jeonse"] as const).map((k) => (
              <Link
                key={k}
                href={href({ type: k })}
                className={`rounded-xl py-2.5 text-center text-sm font-bold ${k === kind ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-500"}`}
              >
                {KIND_TEXT[k].name}
              </Link>
            ))}
          </div>

          <div className="mt-6 flex flex-wrap items-end gap-x-6 gap-y-2">
            <div>
              <p className="text-sm font-bold text-slate-500">
                {name} {KIND_TEXT[kind].name} · {latestDate.replace(/-/g, ".")} 기준
              </p>
              <p className="mt-1 text-4xl font-black" style={{ color: KIND_TEXT[kind].color }}>
                {fmt(now.value)}
                <span className="ml-2 text-base font-bold">
                  <Change value={now.value} prev={now.prev} />
                </span>
              </p>
            </div>
            <p className="pb-1 text-sm font-semibold text-slate-700">{sentimentLabel(now.value, kind)}</p>
          </div>

          <div className="mt-6">
            <SentimentChart dates={series.dates} values={values} color={KIND_TEXT[kind].color} label={`${name} ${KIND_TEXT[kind].name}`} />
          </div>
        </section>

        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-black">지역별 이번 주 수급지수</h2>
            <table className="mt-3 w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-xs text-slate-500">
                  <th className="py-2 text-left font-semibold">지역</th>
                  <th className="py-2 text-right font-semibold">매매수급</th>
                  <th className="py-2 text-right font-semibold">전세수급</th>
                </tr>
              </thead>
              <tbody>
                {featured.map((r) => {
                  const s = latestValue(data.sale[r.id] ?? []);
                  const j = latestValue(data.jeonse[r.id] ?? []);
                  return (
                    <tr key={r.id} className={`border-b border-slate-50 ${r.id === regionId ? "bg-blue-50/60" : ""}`}>
                      <td className="py-2.5">
                        <Link href={href({ region: r.id })} className="font-bold hover:text-blue-600">
                          {regionLabel(r)}
                        </Link>
                      </td>
                      <td className="py-2.5 text-right tabular-nums">
                        <b>{fmt(s.value)}</b> <span className="text-xs"><Change value={s.value} prev={s.prev} /></span>
                      </td>
                      <td className="py-2.5 text-right tabular-nums">
                        <b>{fmt(j.value)}</b> <span className="text-xs"><Change value={j.value} prev={j.prev} /></span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>

          <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-black">{name} 최근 12주</h2>
            <table className="mt-3 w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-xs text-slate-500">
                  <th className="py-2 text-left font-semibold">기준일</th>
                  <th className="py-2 text-right font-semibold">매매수급</th>
                  <th className="py-2 text-right font-semibold">전세수급</th>
                </tr>
              </thead>
              <tbody>
                {recent.map((row) => (
                  <tr key={row.date} className="border-b border-slate-50">
                    <td className="py-2.5 font-semibold">{row.date.replace(/-/g, ".")}</td>
                    <td className="py-2.5 text-right tabular-nums">{fmt(row.sale)}</td>
                    <td className="py-2.5 text-right tabular-nums">{fmt(row.jeonse)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-3 text-xs text-slate-500">
              {name} 지금 매매 {fmt(sale.value)} · 전세 {fmt(jeonse.value)}
            </p>
          </section>
        </div>

        <section className="mt-6 rounded-3xl border border-slate-200 bg-white p-5 text-sm leading-relaxed text-slate-600 shadow-sm sm:p-7">
          <h2 className="text-lg font-black text-slate-900">수급지수 읽는 법</h2>
          <ul className="mt-3 list-disc space-y-1.5 pl-5">
            <li>한국부동산원이 매주 표본 중개업소에 수요와 공급 중 어느 쪽이 많은지 물어 0~200 사이 값으로 만든 지수예요.</li>
            <li>100보다 크면 사려는(전세를 구하려는) 사람이, 100보다 작으면 팔려는(전세를 내놓으려는) 사람이 더 많다는 뜻이에요.</li>
            <li>가격보다 먼저 움직이는 경우가 많아 시장 분위기가 바뀌는 신호로 봐요. 다만 실제 거래량·실거래가와 함께 보는 것이 좋아요.</li>
            <li>월요일 기준 조사 결과가 보통 그 주 목요일 오후에 발표되고, 이 페이지는 매일 오후 새 자료가 있는지 확인해요.</li>
          </ul>
          <p className="mt-4">
            <Link href="/rankings" className="font-bold text-blue-600 hover:underline">
              이번 주 실거래가·신고가 순위 보기 ›
            </Link>
          </p>
        </section>
      </main>
    </div>
  );
}
