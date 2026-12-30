import type { Metadata } from "next";
import Link from "next/link";
import {
  getNewsPageData,
  NEWS_PUBLISH_HOUR_KST,
  NEWS_TOPICS,
  type NewsDigestItem,
  type NewsHeadline,
  type NewsTopicKey,
} from "@/lib/realEstateNews";
import { getMarketSentiment, latestValue } from "@/lib/marketSentiment";
import { NOINDEX } from "@/lib/indexability";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "오늘의 부동산 뉴스 — 정책·시세·청약·재개발·전월세 핵심 5건",
  description:
    "매일 아침 정책·제도, 시세·거래, 분양·청약, 재개발·재건축, 전월세·대출 분야에서 가장 많이 보도된 부동산 뉴스 5건을 골라 전해 드립니다.",
  alternates: { canonical: "/news" },
  // 다른 언론사 기사로 가는 링크 모음이라 검색 결과에는 내보내지 않는다
  ...NOINDEX,
};

const TOPIC_STYLE: Record<NewsTopicKey, { chip: string; panel: string; accent: string }> = {
  policy: { chip: "bg-blue-50 text-blue-700 border-blue-200", panel: "from-blue-500 to-indigo-600", accent: "text-blue-600" },
  market: { chip: "bg-rose-50 text-rose-700 border-rose-200", panel: "from-rose-500 to-orange-500", accent: "text-rose-600" },
  subscription: { chip: "bg-emerald-50 text-emerald-700 border-emerald-200", panel: "from-emerald-500 to-teal-600", accent: "text-emerald-600" },
  renewal: { chip: "bg-amber-50 text-amber-800 border-amber-200", panel: "from-amber-500 to-orange-600", accent: "text-amber-600" },
  rent: { chip: "bg-violet-50 text-violet-700 border-violet-200", panel: "from-violet-500 to-purple-600", accent: "text-violet-600" },
};

const topicOf = (key: NewsTopicKey) => NEWS_TOPICS.find((topic) => topic.key === key)!;

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];
function formatDigestDate(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const weekday = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${y}.${String(m).padStart(2, "0")}.${String(d).padStart(2, "0")} (${weekday})`;
}

function formatTime(iso: string): string {
  const kst = new Date(new Date(iso).getTime() + 9 * 60 * 60 * 1000);
  const hour = kst.getUTCHours();
  const minute = String(kst.getUTCMinutes()).padStart(2, "0");
  return `${kst.getUTCMonth() + 1}.${kst.getUTCDate()} ${hour < 12 ? "오전" : "오후"} ${hour % 12 || 12}:${minute}`;
}

function TopicChip({ topic }: { topic: NewsTopicKey }) {
  return (
    <span className={`rounded-md border px-2 py-0.5 text-[11px] font-extrabold ${TOPIC_STYLE[topic].chip}`}>
      {topicOf(topic).label}
    </span>
  );
}

function Meta({ item }: { item: NewsHeadline }) {
  return (
    <span className="text-xs font-semibold text-slate-400">
      {item.source} · {formatTime(item.publishedAt)}
    </span>
  );
}

function RelatedList({ related }: { related: NewsHeadline[] }) {
  if (related.length === 0) return null;
  return (
    <ul className="mt-3 space-y-1.5">
      {related.map((headline) => (
        <li key={headline.url} className="flex gap-2 text-[13px] leading-snug text-slate-500">
          <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-slate-300" />
          <a href={headline.url} target="_blank" rel="noopener noreferrer" className="line-clamp-1 hover:text-slate-800 hover:underline">
            {headline.title} <span className="text-slate-400">— {headline.source}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

function FeaturedCard({ item }: { item: NewsDigestItem }) {
  const topic = topicOf(item.topic);
  return (
    <article className="grid overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <a
        href={item.url}
        target="_blank"
        rel="noopener noreferrer"
        className={`relative flex min-h-[180px] flex-col justify-between bg-gradient-to-br p-6 text-white md:min-h-[260px] ${TOPIC_STYLE[item.topic].panel}`}
      >
        <span className="text-xs font-extrabold tracking-widest text-white/80">TODAY&apos;S TOP NEWS</span>
        <span className="text-7xl drop-shadow-sm md:text-8xl" aria-hidden>
          {topic.icon}
        </span>
        <span className="text-sm font-bold text-white/90">{topic.label}</span>
      </a>
      <div className="flex flex-col p-6 md:p-8">
        <div className="flex items-center gap-2">
          <TopicChip topic={item.topic} />
          <Meta item={item} />
        </div>
        <a href={item.url} target="_blank" rel="noopener noreferrer" className="mt-3 block">
          <h2 className="text-xl font-black leading-snug tracking-tight text-slate-900 hover:underline md:text-2xl">
            {item.title}
          </h2>
        </a>
        {item.related.length > 0 && (
          <>
            <p className="mt-5 text-xs font-extrabold text-slate-400">같은 소식, 다른 언론 보도</p>
            <RelatedList related={item.related} />
          </>
        )}
      </div>
    </article>
  );
}

function IssueRow({ item, rank }: { item: NewsDigestItem; rank: number }) {
  return (
    <li className="border-b border-slate-100 py-5 last:border-b-0">
      <div className="flex items-center gap-2">
        <span className={`text-sm font-black ${TOPIC_STYLE[item.topic].accent}`}>{rank}</span>
        <TopicChip topic={item.topic} />
        <Meta item={item} />
      </div>
      <a href={item.url} target="_blank" rel="noopener noreferrer" className="mt-2 block">
        <h3 className="text-base font-extrabold leading-snug text-slate-900 hover:underline md:text-lg">{item.title}</h3>
      </a>
      <RelatedList related={item.related} />
    </li>
  );
}

export default async function NewsPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const { date } = await searchParams;
  const [{ digest, archiveDates, error }, sentiment] = await Promise.all([getNewsPageData(date), getMarketSentiment()]);
  const sentimentRows = sentiment
    ? (
        [
          ["50001", "전국"],
          ["50002", "수도권"],
          ["50008", "서울"],
          ["50003", "지방권"],
        ] as const
      ).map(([id, label]) => ({ id, label, ...latestValue(sentiment.sale[id] ?? []) }))
    : [];
  const [featured, ...rest] = digest?.items ?? [];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <Link href="/" className="flex items-center gap-2 text-lg font-black tracking-tight text-slate-900">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-600 text-sm font-black text-white">F</span>
              <span>찾아줘</span>
            </Link>
            <span className="hidden text-slate-300 sm:inline">|</span>
            <span className="hidden text-sm font-bold text-slate-600 sm:inline">부동산뉴스</span>
          </div>
          <nav aria-label="주요 서비스 이동" className="flex items-center gap-3 text-xs font-semibold text-slate-600 sm:gap-5 sm:text-sm">
            <Link href="/" className="hover:text-blue-600">지도 홈</Link>
            <Link href="/search" className="hover:text-blue-600">아파트 검색</Link>
            <Link href="/redevelopment" className="hidden hover:text-blue-600 sm:inline">재개발</Link>
            <Link href="/subscriptions" className="hidden hover:text-blue-600 sm:inline">분양·청약</Link>
            <Link href="/insights" className="hover:text-blue-600">부동산 가이드</Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-extrabold tracking-widest text-blue-600">DAILY REAL ESTATE NEWS</p>
            <h1 className="mt-1 text-2xl font-black tracking-tight sm:text-3xl">오늘의 부동산 뉴스</h1>
          </div>
          {digest && (
            <p className="text-sm font-bold text-slate-500">
              {formatDigestDate(digest.date)} · 오전 {NEWS_PUBLISH_HOUR_KST}시 기준 {digest.items.length}건
            </p>
          )}
        </div>

        <div className="mt-4 flex flex-wrap gap-2" aria-label="뉴스 분야">
          {NEWS_TOPICS.map((topic) => (
            <span key={topic.key} className={`rounded-full border px-3 py-1 text-xs font-bold ${TOPIC_STYLE[topic.key].chip}`}>
              {topic.icon} {topic.label}
            </span>
          ))}
        </div>

        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
          <div className="min-w-0 space-y-6">
            {!digest || !featured ? (
              <div className="rounded-3xl border border-slate-200 bg-white p-10 text-center text-sm font-semibold text-slate-500">
                {error ?? "오늘의 뉴스를 불러오지 못했어요. 잠시 후 다시 확인해 주세요."}
              </div>
            ) : (
              <>
                <FeaturedCard item={featured} />
                {rest.length > 0 && (
                  <section className="rounded-3xl border border-slate-200 bg-white px-6 py-2 shadow-sm md:px-8">
                    <h2 className="flex items-baseline gap-2 pt-5 text-lg font-black">
                      이슈 <span className="text-sm font-bold text-slate-400">오늘의 시장 이슈</span>
                    </h2>
                    <ol>
                      {rest.map((item, index) => (
                        <IssueRow key={item.url} item={item} rank={index + 2} />
                      ))}
                    </ol>
                  </section>
                )}
              </>
            )}
          </div>

          <aside className="space-y-4">
            {sentimentRows.length > 0 && (
              <Link
                href="/market-sentiment"
                className="block rounded-3xl border border-slate-200 bg-white p-5 shadow-sm transition-shadow hover:shadow-md"
              >
                <div className="flex items-baseline justify-between">
                  <h2 className="text-sm font-black">이번 주 매수 심리</h2>
                  <span className="text-[11px] font-semibold text-slate-400">
                    {sentiment?.dates.at(-1)?.slice(5).replace("-", ".")} 기준
                  </span>
                </div>
                <ul className="mt-3 space-y-2">
                  {sentimentRows.map((row) => {
                    const diff = row.value != null && row.prev != null ? Math.round((row.value - row.prev) * 10) / 10 : null;
                    return (
                      <li key={row.id} className="flex items-center justify-between text-sm">
                        <span className="font-semibold text-slate-600">{row.label}</span>
                        <span className="tabular-nums">
                          <b className={row.value != null && row.value >= 100 ? "text-rose-600" : "text-blue-600"}>{row.value?.toFixed(1) ?? "-"}</b>
                          {diff != null && diff !== 0 && (
                            <span className={`ml-1.5 text-xs ${diff > 0 ? "text-rose-500" : "text-blue-500"}`}>
                              {diff > 0 ? "▲" : "▼"}
                              {Math.abs(diff).toFixed(1)}
                            </span>
                          )}
                        </span>
                      </li>
                    );
                  })}
                </ul>
                <p className="mt-3 text-[11px] leading-relaxed text-slate-400">
                  아파트 매매수급지수 · 100보다 크면 사려는 사람이 더 많아요 · 한국부동산원
                </p>
                <p className="mt-2 text-xs font-bold text-blue-600">지역별 추이 보기 ›</p>
              </Link>
            )}
            {digest && (
              <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                <h2 className="text-sm font-black">오늘의 헤드라인</h2>
                <ol className="mt-3 space-y-3">
                  {digest.items.map((item, index) => (
                    <li key={item.url} className="flex gap-3">
                      <span className="w-4 shrink-0 text-sm font-black text-blue-600">{index + 1}</span>
                      <a href={item.url} target="_blank" rel="noopener noreferrer" className="min-w-0">
                        <span className="line-clamp-2 text-[13px] font-bold leading-snug text-slate-800 hover:underline">{item.title}</span>
                        <span className="mt-0.5 block text-[11px] font-semibold text-slate-400">{topicOf(item.topic).label}</span>
                      </a>
                    </li>
                  ))}
                </ol>
              </section>
            )}

            {archiveDates.length > 1 && (
              <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                <h2 className="text-sm font-black">지난 뉴스</h2>
                <ul className="mt-3 grid grid-cols-2 gap-1.5">
                  {archiveDates.slice(0, 14).map((archiveDate) => {
                    const active = archiveDate === digest?.date;
                    return (
                      <li key={archiveDate}>
                        <Link
                          href={archiveDate === archiveDates[0] ? "/news" : `/news?date=${archiveDate}`}
                          className={`block rounded-lg px-2 py-1.5 text-center text-xs font-bold ${
                            active ? "bg-slate-900 text-white" : "bg-slate-50 text-slate-600 hover:bg-slate-100"
                          }`}
                        >
                          {formatDigestDate(archiveDate).slice(5)}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            <p className="px-1 text-[11px] leading-relaxed text-slate-400">
              매일 오전 {NEWS_PUBLISH_HOUR_KST}시, 지난 24시간 동안의 보도 가운데 분야별로 가장 많이 다뤄진 소식을 1건씩
              골랐습니다. 제목을 누르면 해당 언론사 기사로 이동합니다. 출처: Google 뉴스 검색.
            </p>
          </aside>
        </div>
      </main>
    </div>
  );
}
