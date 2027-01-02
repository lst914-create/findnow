"use client";

import SupportChat from "./SupportChat";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { RankedVolume, RankingSlice } from "@/lib/tradeRankings";

/**
 * 홈 왼쪽 패널 (네이버부동산 '부동산 홈' 방식):
 * 바로가기 · 요즘 거래 많은 아파트(지역 탭) · 오늘의 부동산 뉴스 · 사이트 소개.
 */

export const HOME_SHORTCUTS = [
  { href: "/search", icon: "🏢", label: "아파트 찾기" },
  { href: "/apt", icon: "📍", label: "지역별 실거래가" },
  { href: "/compare", icon: "⚖️", label: "아파트 비교" },
  { href: "/rankings", icon: "📈", label: "실거래 순위", hot: true },
  { href: "/market-sentiment", icon: "📊", label: "매수 심리" },
  { href: "/insights", icon: "📘", label: "부동산 가이드" },
  { href: "/commute", icon: "🚇", label: "직장 근처", hot: true },
  { href: "/redevelopment", icon: "🔨", label: "재개발 지도" },
  { href: "/redevelopment/recommend", icon: "🎯", label: "구역 추천", hot: true },
  { href: "/subscriptions", icon: "🏗️", label: "분양·청약" },
  { href: "/land-register", icon: "📚", label: "대장 조회", hot: true },
  { href: "/land-permits", icon: "📑", label: "토허제 현황", hot: true },
  { href: "/upgrade", icon: "🪜", label: "상급지 갈아타기", hot: true },
  { href: "/field-visit", icon: "📸", label: "임장 요청", hot: true },
  { href: "/regional", icon: "📍", label: "지역정보" },
  { href: "/lost-found", icon: "🔎", label: "분실물 찾기" },
  { href: "/community", icon: "💬", label: "커뮤니티" },
] as const;

const SCOPES = ["전국", "서울", "경기", "인천", "부산", "대구", "대전", "광주"] as const;

type News = { title: string; source: string; url: string; publishedAt: string };

const won = (manwon: number) => {
  if (!manwon) return "";
  const uk = manwon / 10000;
  return uk >= 1 ? `${uk >= 10 ? uk.toFixed(1).replace(/\.0$/, "") : uk.toFixed(1)}억` : `${manwon.toLocaleString()}만`;
};

function PopularApartments() {
  const [scope, setScope] = useState<(typeof SCOPES)[number]>("전국");
  const [rows, setRows] = useState<RankedVolume[] | null>(null);
  const [days, setDays] = useState("30");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    setRows(null);
    setFailed(false);
    fetch(`/api/transactions/rankings?scope=${encodeURIComponent(scope)}`)
      .then((r) => (r.ok ? (r.json() as Promise<RankingSlice>) : Promise.reject()))
      .then((slice) => {
        if (!alive) return;
        const thirty = slice.periods["30d"]?.volume || [];
        const seven = slice.periods["7d"]?.volume || [];
        const list = thirty.length ? thirty : seven;
        setDays(thirty.length ? "30" : "7");
        setRows(list.slice(0, 10));
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [scope]);

  return (
    <section aria-labelledby="home-popular" className="space-y-3">
      <div className="flex items-baseline justify-between">
        <h2 id="home-popular" className="text-base font-extrabold text-slate-900">요즘 거래 많은 아파트</h2>
        <span className="text-[11px] text-slate-400">최근 {days}일 매매 기준</span>
      </div>
      <div className="flex gap-1.5 overflow-x-auto scrollbar-none">
        {SCOPES.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setScope(s)}
            className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold transition-colors ${scope === s ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-500 hover:bg-slate-200"}`}
          >
            {s}
          </button>
        ))}
      </div>
      {failed ? (
        <p className="rounded-xl bg-slate-50 px-3 py-4 text-center text-xs text-slate-500">순위를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.</p>
      ) : !rows ? (
        <div className="space-y-2">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="h-14 animate-pulse rounded-xl bg-slate-100" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <p className="rounded-xl bg-slate-50 px-3 py-4 text-center text-xs text-slate-500">이 지역은 최근 거래 순위가 아직 없어요.</p>
      ) : (
        <ol className="divide-y divide-slate-100">
          {rows.map((r, i) => (
            <li key={r.id}>
              <Link href={`/apt/${encodeURIComponent(r.id)}`} className="flex items-start gap-3 py-2.5 hover:bg-slate-50 rounded-lg px-1 -mx-1">
                <span className={`w-5 shrink-0 text-sm font-black ${i < 3 ? "text-brand-600" : "text-slate-400"}`}>{i + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold text-slate-900">{r.name}</span>
                  <span className="block truncate text-xs text-slate-500">
                    {r.region} {r.district}
                  </span>
                  <span className="mt-0.5 block text-[11px] text-slate-500">
                    매매 <b className="text-slate-700">{r.count.toLocaleString()}건</b>
                    {r.latestPrice ? (
                      <>
                        {" · 최근 "}
                        <b className="text-rose-600">{won(r.latestPrice)}</b>
                        {r.latestAreaSqm ? ` (${Math.round(r.latestAreaSqm)}㎡)` : ""}
                      </>
                    ) : null}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      )}
      <Link href="/rankings" className="block rounded-xl border border-slate-200 py-2 text-center text-xs font-bold text-slate-600 hover:bg-slate-50">
        실거래 순위 전체 보기 →
      </Link>
    </section>
  );
}

function TodayNews() {
  const [items, setItems] = useState<News[] | null>(null);
  useEffect(() => {
    let alive = true;
    fetch("/api/news/today")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: { items: News[] }) => alive && setItems(d.items || []))
      .catch(() => alive && setItems([]));
    return () => {
      alive = false;
    };
  }, []);
  if (items && items.length === 0) return null;
  return (
    <section aria-labelledby="home-news" className="space-y-2">
      <div className="flex items-baseline justify-between">
        <h2 id="home-news" className="text-base font-extrabold text-slate-900">오늘의 부동산 뉴스</h2>
        <Link href="/news" className="text-[11px] font-bold text-slate-400 hover:text-slate-600">더보기 →</Link>
      </div>
      {!items ? (
        <div className="space-y-2">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-10 animate-pulse rounded-xl bg-slate-100" />
          ))}
        </div>
      ) : (
        <ul className="divide-y divide-slate-100">
          {items.slice(0, 5).map((n) => (
            <li key={n.url}>
              <a href={n.url} target="_blank" rel="noopener noreferrer" className="block py-2 hover:bg-slate-50 rounded-lg px-1 -mx-1">
                <span className="line-clamp-2 text-[13px] font-semibold leading-snug text-slate-800">{n.title}</span>
                <span className="mt-0.5 block text-[11px] text-slate-400">{n.source}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function HomeSidePanel() {
  const [supportOpen, setSupportOpen] = useState(false);
  return (
    <div className="space-y-6">
      <nav aria-label="바로가기" className="grid grid-cols-4 gap-1.5">
        {HOME_SHORTCUTS.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="relative flex flex-col items-center gap-1 rounded-xl border border-slate-100 bg-slate-50 py-2 text-[10px] font-bold tracking-tight text-slate-700 hover:border-brand-200 hover:bg-brand-50 hover:text-brand-700 transition-colors"
          >
            <span className="text-lg" aria-hidden>{item.icon}</span>
            <span className="whitespace-nowrap">{item.label}</span>
            {"hot" in item && item.hot && (
              <span className="absolute -top-1 right-1 rounded bg-rose-500 px-1 py-0.5 text-[8px] font-extrabold leading-none text-white">NEW</span>
            )}
          </Link>
        ))}
      </nav>

      <section aria-labelledby="home-guides" className="space-y-2 rounded-2xl border border-indigo-100 bg-indigo-50/40 p-4">
        <div className="flex items-baseline justify-between">
          <h2 id="home-guides" className="text-base font-extrabold text-slate-900">추천 부동산 가이드</h2>
          <Link href="/insights" className="text-xs font-bold text-indigo-700 hover:underline">전체 보기 →</Link>
        </div>
        <ul className="divide-y divide-slate-100">
          <li>
            <Link href="/insights/first-time-homebuyer-checklist" className="block rounded-lg px-1 py-2 -mx-1 hover:bg-slate-50">
              <span className="block text-[13px] font-semibold leading-snug text-slate-800">생애최초 내 집 마련 7단계 체크리스트</span>
              <span className="mt-0.5 block text-[11px] text-slate-400">대출·세금·계약 · 예산부터 등기까지</span>
            </Link>
          </li>
          <li>
            <Link href="/insights/redevelopment-contribution-guide" className="block rounded-lg px-1 py-2 -mx-1 hover:bg-slate-50">
              <span className="block text-[13px] font-semibold leading-snug text-slate-800">재개발·재건축 추가분담금과 비례율 읽는 법</span>
              <span className="mt-0.5 block text-[11px] text-slate-400">재개발·정비사업 · 권리가액 계산 예시</span>
            </Link>
          </li>
          <li>
            <Link href="/insights/apt-supply-volume-market-guide" className="block rounded-lg px-1 py-2 -mx-1 hover:bg-slate-50">
              <span className="block text-[13px] font-semibold leading-snug text-slate-800">아파트 입주 물량이 매매·전세에 미치는 영향</span>
              <span className="mt-0.5 block text-[11px] text-slate-400">실거래·시세 · 생활권 수급 점검</span>
            </Link>
          </li>
        </ul>
      </section>

      <PopularApartments />

      <TodayNews />

      <section aria-labelledby="home-about" className="rounded-2xl bg-slate-50 p-4">
        <h2 id="home-about" className="text-sm font-extrabold text-slate-900">찾아줘는 어떤 곳인가요?</h2>
        <p className="mt-1.5 text-xs leading-relaxed text-slate-600 break-keep">
          전국 아파트의 매매·전세·월세 실거래가를 지도에서 바로 비교하고, 재개발·재건축 구역과 분양·청약 일정, 학군·교통 같은 생활 정보까지 한곳에서 확인할 수 있는 부동산 정보 서비스입니다.
          지도를 움직이면 그 지역 단지의 최근 실거래가가 표시되고, 단지를 누르면 시세 흐름과 상세 정보를 볼 수 있어요.
        </p>
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-bold text-brand-600">
          <Link href="/about" className="hover:underline">사이트 소개</Link>
          <Link href="/contact" className="hover:underline">문의하기</Link>
          <button type="button" onClick={() => setSupportOpen(true)}>💬 고객센터 (자동 안내)</button>
        </div>
      </section>
      <SupportChat open={supportOpen} onClose={() => setSupportOpen(false)} />
    </div>
  );
}
