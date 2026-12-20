import type { Metadata } from "next";
import Link from "next/link";
import {
  getArticleImages,
  INSIGHT_CATEGORIES,
  type InsightCategory,
} from "@/data/insightArticles";
import { getAllInsightArticles } from "@/lib/insightStore";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "부동산 가이드·인사이트 — 실거래가·재개발·청약·입지 분석",
  description:
    "아파트 실거래가 해석법, 재개발 추진 단계, 청약 가점 계산, 주택담보대출 DSR·LTV, 지역별 입지 분석까지 내 집 마련에 필요한 핵심 부동산 가이드를 확인하세요.",
  alternates: {
    canonical: "/insights",
  },
};

const CATEGORY_COLORS: Record<InsightCategory, string> = {
  "실거래·시세": "bg-blue-50 text-blue-700 border-blue-200",
  "재개발·정비사업": "bg-amber-50 text-amber-800 border-amber-200",
  "분양·청약": "bg-emerald-50 text-emerald-700 border-emerald-200",
  "대출·세금·계약": "bg-purple-50 text-purple-700 border-purple-200",
  "지역·입지": "bg-rose-50 text-rose-700 border-rose-200",
};

export default async function InsightsPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string }>;
}) {
  const { category } = await searchParams;
  const allArticles = await getAllInsightArticles();
  const activeCategory = INSIGHT_CATEGORIES.includes(category as InsightCategory)
    ? (category as InsightCategory)
    : null;

  const filteredArticles = activeCategory
    ? allArticles.filter((article) => article.category === activeCategory)
    : allArticles;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="flex items-center gap-2 text-lg font-black tracking-tight text-slate-900"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-600 text-sm font-black text-white">
                F
              </span>
              <span>찾아줘</span>
            </Link>
            <span className="hidden text-slate-300 sm:inline">|</span>
            <span className="hidden text-sm font-bold text-slate-600 sm:inline">
              부동산 가이드·인사이트
            </span>
          </div>
          <nav
            aria-label="주요 서비스 이동"
            className="flex items-center gap-3 text-xs font-semibold text-slate-600 sm:gap-5 sm:text-sm"
          >
            <Link href="/" className="hover:text-blue-600">
              지도 홈
            </Link>
            <Link href="/search" className="hover:text-blue-600">
              아파트 검색
            </Link>
            <Link href="/redevelopment" className="hidden hover:text-blue-600 sm:inline">
              재개발
            </Link>
            <Link href="/subscriptions" className="hidden hover:text-blue-600 sm:inline">
              분양·청약
            </Link>
            <Link href="/regional" className="hover:text-blue-600">
              지역정보
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
        <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-10">
          <p className="text-xs font-extrabold tracking-widest text-blue-600">
            FINDNOW REAL ESTATE GUIDE
          </p>
          <h1 className="mt-2 text-2xl font-black tracking-tight text-slate-900 sm:text-4xl">
            부동산 실전 가이드·인사이트
          </h1>
          <p className="mt-3 max-w-3xl text-sm leading-relaxed text-slate-600 sm:text-base">
            국토교통부 실거래가 해석부터 재개발 사업성 분석, 청약 가점 전략, 대출·등기 체크리스트까지
            집을 찾고 계약할 때 반드시 알아야 할 핵심 기준을 알기 쉽게 정리했습니다.
          </p>

          <div className="mt-6 flex flex-wrap gap-2">
            <Link
              href="/insights"
              className={`rounded-full border px-4 py-2 text-xs font-bold transition-colors sm:text-sm ${
                !activeCategory
                  ? "border-slate-900 bg-slate-900 text-white"
                  : "border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300 hover:bg-white"
              }`}
            >
              전체 ({allArticles.length})
            </Link>
            {INSIGHT_CATEGORIES.map((cat) => {
              const count = allArticles.filter((a) => a.category === cat).length;
              const isSelected = activeCategory === cat;
              return (
                <Link
                  key={cat}
                  href={`/insights?category=${encodeURIComponent(cat)}`}
                  className={`rounded-full border px-4 py-2 text-xs font-bold transition-colors sm:text-sm ${
                    isSelected
                      ? "border-blue-600 bg-blue-600 text-white"
                      : "border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300 hover:bg-white"
                  }`}
                >
                  {cat} ({count})
                </Link>
              );
            })}
            <Link
              href="/insights/glossary"
              className="rounded-full border border-emerald-600 bg-emerald-50 px-4 py-2 text-xs font-bold text-emerald-700 transition-colors hover:bg-emerald-600 hover:text-white sm:text-sm"
            >
              부동산 용어사전
            </Link>
          </div>
        </section>

        <section className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3" aria-label="가이드 목록">
          {filteredArticles.map((article) => {
            const coverImage = getArticleImages(article)[0];
            return (
              <article
                key={article.slug}
                className="flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition-shadow hover:shadow-md"
              >
                <div>
                  {coverImage && (
                    <Link href={`/insights/${article.slug}`} className="block overflow-hidden bg-slate-100">
                      <img
                        src={coverImage.src}
                        alt={coverImage.alt}
                        className="h-44 w-full object-cover transition-transform duration-300 hover:scale-[1.02]"
                        loading="lazy"
                      />
                    </Link>
                  )}
                  <div className="p-6 pb-0">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                          CATEGORY_COLORS[article.category]
                        }`}
                      >
                        {article.category}
                      </span>
                      <span className="text-xs font-medium text-slate-400">
                        약 {article.readMinutes}분 읽기
                      </span>
                    </div>
                    <h2 className="mt-3 text-lg font-extrabold leading-snug text-slate-900">
                      <Link
                        href={`/insights/${article.slug}`}
                        className="hover:text-blue-600"
                      >
                        {article.title}
                      </Link>
                    </h2>
                    <p className="mt-2.5 line-clamp-3 text-sm leading-relaxed text-slate-600">
                      {article.summary}
                    </p>
                  </div>
                </div>

                <div className="mt-5 flex items-center justify-between border-t border-slate-100 px-6 py-4 text-xs">
                  <time dateTime={article.updatedAt} className="text-slate-400">
                    {article.updatedAt} 기준
                  </time>
                  <Link
                    href={`/insights/${article.slug}`}
                    className="font-bold text-blue-600 hover:text-blue-700"
                  >
                    자세히 읽기 →
                  </Link>
                </div>
              </article>
            );
          })}
        </section>
      </main>
    </div>
  );
}
