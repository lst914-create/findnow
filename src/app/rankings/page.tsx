"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { RANKING_SCOPES, type RankedTrade, type RankedVolume, type RankingPeriod, type RankingSlice } from "@/lib/tradeRankings";

const PERIOD_LABELS: Record<RankingPeriod, string> = { "1d": "전일", "7d": "최근 7일", "30d": "최근 30일", "90d": "최근 3개월" };

const TABS = [
  { key: "trades", label: "실거래가", desc: "기간 안에 계약된 매매 거래를 가격이 높은 순서로 (한 단지 여러 건 포함, 최대 30건)" },
  { key: "newHighs", label: "신고가", desc: "최근 5년 같은 평형 거래 중 가장 비싼 값을 넘어선 거래 (단지별 1건)" },
  { key: "volume", label: "거래량", desc: "기간 안에 매매 계약이 가장 많았던 단지" },
  { key: "priciest", label: "최고가", desc: "기간 안에 가장 비싸게 계약된 거래 (단지별 1건)" },
] as const;
type TabKey = (typeof TABS)[number]["key"];

/** 만원 → "12억 3,500만" / "8,900만" */
function won(manwon: number) {
  if (!manwon) return "-";
  const eok = Math.floor(manwon / 10000);
  const rest = manwon % 10000;
  if (!eok) return `${rest.toLocaleString()}만`;
  return rest ? `${eok}억 ${rest.toLocaleString()}만` : `${eok}억`;
}
const pyeong = (sqm: number) => Math.round((sqm * 1.3) / 3.3058); // 전용 → 대략적인 공급평형
const shortDate = (d: string) => d.slice(5).replace("-", ".");

function RankBadge({ rank }: { rank: number }) {
  const tone = rank === 1 ? "bg-amber-400 text-white" : rank === 2 ? "bg-slate-400 text-white" : rank === 3 ? "bg-orange-400 text-white" : "bg-slate-100 text-slate-500";
  return <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-black ${tone}`}>{rank}</span>;
}

function Place({ item }: { item: { id: string; name: string; region: string; district: string } }) {
  return (
    <div className="min-w-0">
      <Link href={`/apt/${item.id}`} className="block truncate font-bold text-slate-900 hover:text-blue-700 hover:underline">{item.name}</Link>
      <p className="truncate text-xs text-slate-500">{item.region} {item.district}</p>
    </div>
  );
}

function TradeRow({ item, rank, showPrev }: { item: RankedTrade; rank: number; showPrev: boolean }) {
  const rise = item.prevHigh ? item.price - item.prevHigh : 0;
  const pct = item.prevHigh ? (rise / item.prevHigh) * 100 : 0;
  return (
    <li className="flex items-center gap-3 px-4 py-3.5 sm:px-5">
      <RankBadge rank={rank} />
      <div className="min-w-0 flex-1">
        <Place item={item} />
        <p className="mt-0.5 text-xs text-slate-500">
          전용 {item.areaSqm.toFixed(0)}㎡({pyeong(item.areaSqm)}평){item.floor != null ? ` · ${item.floor}층` : ""} · {shortDate(item.dealDate)} 계약
        </p>
      </div>
      <div className="shrink-0 text-right">
        <p className="text-base font-black text-slate-900 sm:text-lg">{won(item.price)}</p>
        {showPrev && item.prevHigh ? (
          <p className="text-xs font-bold text-rose-600" title={`이전 최고가 ${won(item.prevHigh)} (${item.prevHighDate})`}>
            ▲ {won(rise)} (+{pct.toFixed(1)}%)
          </p>
        ) : null}
        {showPrev && item.prevHigh ? <p className="text-[11px] text-slate-400">이전 {won(item.prevHigh)} · {item.prevHighDate?.slice(2).replaceAll("-", ".")}</p> : null}
      </div>
    </li>
  );
}

function VolumeRow({ item, rank, max }: { item: RankedVolume; rank: number; max: number }) {
  return (
    <li className="flex items-center gap-3 px-4 py-3.5 sm:px-5">
      <RankBadge rank={rank} />
      <div className="min-w-0 flex-1">
        <Place item={item} />
        <div className="mt-1.5 h-1.5 w-full max-w-56 overflow-hidden rounded-full bg-slate-100">
          <div className="h-full rounded-full bg-blue-500" style={{ width: `${Math.max(6, (item.count / max) * 100)}%` }} />
        </div>
      </div>
      <div className="shrink-0 text-right">
        <p className="text-base font-black text-slate-900 sm:text-lg">{item.count}건</p>
        <p className="text-[11px] text-slate-400">최근 {won(item.latestPrice)} · {shortDate(item.latestDate)}</p>
        {item.households ? <p className="text-[11px] text-slate-400">{item.households.toLocaleString()}세대</p> : null}
      </div>
    </li>
  );
}

const SIDO_LABEL: Record<string, string> = {
  서울: "서울 (서울특별시)", 경기: "경기 (경기도)", 인천: "인천 (인천광역시)", 부산: "부산 (부산광역시)", 대구: "대구 (대구광역시)",
  광주: "광주 (광주광역시)", 대전: "대전 (대전광역시)", 울산: "울산 (울산광역시)", 세종: "세종 (세종특별자치시)", 강원: "강원 (강원특별자치도)",
  충북: "충북 (충청북도)", 충남: "충남 (충청남도)", 전북: "전북 (전북특별자치도)", 전남: "전남 (전라남도)", 경북: "경북 (경상북도)",
  경남: "경남 (경상남도)", 제주: "제주 (제주특별자치도)",
};

export default function RankingsPage() {
  const [data, setData] = useState<RankingSlice | null>(null);
  const [failed, setFailed] = useState(false);
  const [period, setPeriod] = useState<RankingPeriod>("30d");
  const [sido, setSido] = useState("전국");
  const [sigungu, setSigungu] = useState("전체");
  const [tab, setTab] = useState<TabKey>("trades");
  const scope = sido === "전국" ? "전국" : sigungu === "전체" ? sido : `${sido} ${sigungu}`;

  // 다른 페이지에서 ?scope=서울 강남구 로 들어오면 그 지역을 먼저 고른다
  useEffect(() => {
    const [qSido, ...qRest] = (new URLSearchParams(window.location.search).get("scope") || "").trim().split(/\s+/);
    if (!qSido || !(RANKING_SCOPES as readonly string[]).includes(qSido)) return;
    const timer = window.setTimeout(() => { setSido(qSido); setSigungu(qRest.join(" ") || "전체"); }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    let active = true;
    fetch(`/api/transactions/rankings?scope=${encodeURIComponent(scope)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: RankingSlice) => { if (active) { setData(d); setFailed(false); } })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [scope]);

  const allScopes = data?.scopes;
  const sigungus = useMemo(
    () => sido === "전국" || !allScopes ? [] : allScopes.filter((s) => s.startsWith(`${sido} `)).map((s) => s.slice(sido.length + 1)).sort((a, b) => a.localeCompare(b, "ko")),
    [allScopes, sido],
  );
  // 새 신고를 수집한 날(보통 오늘)의 전날. 수집이 쉬었으면 마지막으로 수집한 날을 기준으로 한다.
  const yesterday = data ? new Date(Date.parse(`${(data.oneDayBasis === "reported" && data.reportedDay) || data.today}T00:00:00Z`) - 86400000).toISOString().slice(0, 10) : "";
  // 전일: 신고 기준(어제 새로 공개된 매매)이면 reported, 신고 시점 기록이 쌓이기 전이면 어제 계약 기준
  const reportedBasis = data?.oneDayBasis === "reported";
  const weekday = yesterday ? "일월화수목금토"[new Date(`${yesterday}T00:00:00Z`).getUTCDay()] : "";
  const periodLabel = (p: RankingPeriod) => PERIOD_LABELS[p];
  const loadingScope = !!data && data.scope !== scope;
  const current = loadingScope ? undefined : data?.periods[period] ?? undefined;
  const tabInfo = TABS.find((t) => t.key === tab)!;
  const maxVolume = current?.volume[0]?.count || 1;
  // 실거래가 목록이 없는 예전 순위 파일이면 최고가 목록으로 대신 보여 준다
  const tradeList = (key: Exclude<TabKey, "volume">) => (key === "trades" ? current?.trades ?? current?.priciest ?? [] : current?.[key] ?? []);

  return (
    <main className="min-h-screen bg-slate-50 pb-24 text-slate-800">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-3xl items-center gap-3 px-4">
          <Link href="/" className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-600 text-sm font-black text-white">F</Link>
          <h1 className="text-base font-black sm:text-lg">아파트 실거래 순위</h1>
          <Link href="/market-sentiment" className="ml-auto text-sm font-semibold text-slate-500 hover:text-slate-900">매수 심리</Link>
          <Link href="/search" className="text-sm font-semibold text-slate-500 hover:text-slate-900">아파트 찾기 →</Link>
        </div>
      </header>

      <div className="mx-auto max-w-3xl space-y-4 px-4 pt-5">
        <section className="rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-blue-950 p-5 text-white sm:p-7">
          <p className="text-xs font-bold text-blue-300">국토교통부 실거래 신고 · 매일 갱신</p>
          <h2 className="mt-1 text-2xl font-black sm:text-3xl">실거래가 · 신고가 · 거래량 순위</h2>
          <p className="mt-2 text-sm text-slate-300">
            {data ? <>{period === "1d" ? (reportedBasis ? `신고 기준 전일(${yesterday.slice(5).replace("-", ".")} 공개분)` : `계약일 기준 전일(${yesterday.slice(5).replace("-", ".")} ${weekday})`) : `계약일 기준 ${periodLabel(period)}`} · 최근 계약 {data.latestDealDate.replaceAll("-", ".")} · {new Date(data.generatedAt).toLocaleDateString("ko-KR")} 집계</> : "국토교통부 실거래 신고를 매일 모아 지역·기간별 순위를 보여 드립니다."}
          </p>
          {current && (
            <div className="mt-5 grid grid-cols-2 gap-3">
              <div className="rounded-2xl bg-white/10 p-4"><p className="text-xs text-slate-300">{scope} 매매 {period === "1d" && reportedBasis ? "신고" : "계약"}</p><p className="mt-1 text-2xl font-black">{current.tradeCount.toLocaleString()}<span className="text-sm font-bold">건</span></p></div>
              <div className="rounded-2xl bg-white/10 p-4"><p className="text-xs text-slate-300">신고가 거래</p><p className="mt-1 text-2xl font-black text-rose-300">{current.newHighCount.toLocaleString()}<span className="text-sm font-bold text-white">건</span></p></div>
            </div>
          )}
        </section>

        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3 sm:p-4">
          <div className="flex gap-2">
            {(Object.keys(PERIOD_LABELS) as RankingPeriod[]).map((p) => (
              <button key={p} type="button" onClick={() => setPeriod(p)} className={`whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-bold transition active:scale-95 sm:px-4 ${period === p ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>
                {periodLabel(p)}
              </button>
            ))}
          </div>
          {period === "1d" && (
            <p className="text-xs leading-relaxed text-slate-500">
              {reportedBasis
                ? "전일은 가장 최근에 국토교통부에 새로 공개된 매매 신고입니다. 실거래는 계약 후 30일 안에 신고하므로 계약일은 최근 며칠~몇 주 전일 수 있어요."
                : `전일은 어제(${yesterday.slice(5).replace("-", ".")} ${weekday}요일) 계약된 거래입니다. 실거래 신고는 계약 후 30일 안에 하므로 전날 계약은 아직 대부분 신고 전이에요${/[토일]/.test(weekday) ? ". 주말은 계약 자체도 적어요" : ""}. 며칠 동안 건수가 계속 늘어나니 최근 7일·30일도 함께 보세요.`}
            </p>
          )}
          <div>
            <p className="mb-1.5 text-xs font-bold text-slate-500">📍 지역 선택 (시·도 / 시·군·구)</p>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={sido}
                onChange={(e) => { setSido(e.target.value); setSigungu("전체"); }}
                aria-label="시·도"
                className="w-full cursor-pointer rounded-2xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm font-semibold text-slate-800 transition-all focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {RANKING_SCOPES.map((s) => <option key={s} value={s}>{s === "전국" ? "전국 전체" : SIDO_LABEL[s] ?? s}</option>)}
              </select>
              <select
                value={sigungu}
                onChange={(e) => setSigungu(e.target.value)}
                disabled={sido === "전국" || sido === "세종"}
                aria-label="시·군·구"
                className="w-full cursor-pointer rounded-2xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm font-semibold text-slate-800 transition-all focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <option value="전체">시·군·구 전체</option>
                {sigungus.map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
            </div>
          </div>
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="grid grid-cols-4 border-b border-slate-200">
            {TABS.map((t) => (
              <button key={t.key} type="button" onClick={() => setTab(t.key)} className={`py-3 text-sm font-black transition-colors ${tab === t.key ? "border-b-2 border-blue-600 text-blue-700" : "text-slate-400 hover:text-slate-700"}`}>
                {t.label}
              </button>
            ))}
          </div>
          <p className="bg-slate-50 px-4 py-2.5 text-xs text-slate-500 sm:px-5">{tabInfo.desc}</p>

          {failed && <p className="px-5 py-12 text-center text-sm text-slate-500">순위를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</p>}
          {!failed && (!data || loadingScope) && <div className="space-y-3 p-5">{Array.from({ length: 5 }, (_, i) => <div key={i} className="h-12 animate-pulse rounded-xl bg-slate-100" />)}</div>}
          {data && !loadingScope && !current && <p className="px-5 py-12 text-center text-sm text-slate-500">이 기간에 {scope} 매매 신고가 아직 없습니다.</p>}
          {current && (
            <ol className="divide-y divide-slate-100">
              {tab === "volume" && current.volume.map((item, i) => <VolumeRow key={item.id} item={item} rank={i + 1} max={maxVolume} />)}
              {tab !== "volume" && tradeList(tab).map((item, i) => <TradeRow key={`${item.id}-${item.dealDate}-${item.areaSqm}-${item.floor}-${i}`} item={item} rank={i + 1} showPrev={tab === "newHighs"} />)}
              {(tab === "volume" ? current.volume : tradeList(tab)).length === 0 && <li className="px-5 py-12 text-center text-sm text-slate-500">이 기간에 해당하는 거래가 없습니다.</li>}
            </ol>
          )}
        </section>

        <p className="px-1 text-xs leading-5 text-slate-400">
          실거래는 계약 후 30일 안에 신고되므로 최근 며칠의 거래는 앞으로 더 늘어날 수 있습니다. 해제(취소)된 거래, 분양권·입주권, 한 단지에서 하루 10건 이상 한꺼번에 계약된 일괄 거래(분양 전환 등)는 제외했고,
          평형은 전용면적 기준으로 나눴습니다. 사이트 단지와 연결된 거래만 집계합니다.
        </p>
      </div>
    </main>
  );
}
