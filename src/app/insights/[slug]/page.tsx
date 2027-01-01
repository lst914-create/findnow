import type { Metadata } from "next";
import Link from "next/link";
import Script from "next/script";
import { ADSENSE_CLIENT } from "@/lib/adsense";
import { notFound } from "next/navigation";
import { ArticleFooter, ArticleTable } from "@/components/ArticleExtras";
import {
  getArticleFigure,
  getArticleImages,
  INSIGHT_ARTICLES,
} from "@/data/insightArticles";
import {
  getAllInsightArticles,
  getMergedInsightArticleBySlug,
} from "@/lib/insightStore";

export const dynamic = "force-dynamic";

export function generateStaticParams() {
  return INSIGHT_ARTICLES.map((article) => ({
    slug: article.slug,
  }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const article = await getMergedInsightArticleBySlug(slug);
  if (!article) {
    return {
      title: "가이드를 찾을 수 없습니다",
    };
  }

  const figure = getArticleFigure(article);
  return {
    title: article.title,
    description: article.summary,
    keywords: article.keywords,
    alternates: {
      canonical: `/insights/${article.slug}`,
    },
    openGraph: {
      title: article.title,
      description: article.summary,
      type: "article",
      publishedTime: article.publishedAt,
      modifiedTime: article.updatedAt,
      url: `/insights/${article.slug}`,
      ...(figure && { images: [{ url: figure.src, width: figure.width, height: figure.height, alt: figure.alt }] }),
    },
  };
}

export default async function InsightDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const article = await getMergedInsightArticleBySlug(slug);

  if (!article) {
    notFound();
  }

  // 관리자가 같은 주소에 등록한 글도 기본 가이드와 구분한다.
  const showAds = !article.isCustom && article.sections.some(
    section => section.paragraphs.some(paragraph => paragraph.trim().length > 0)
  );
  const allArticles = await getAllInsightArticles();
  const images = getArticleImages(article);
  const figure = getArticleFigure(article);
  const relatedArticles = allArticles
    .filter((item) => item.slug !== article.slug)
    .sort((a, b) =>
      a.category === article.category && b.category !== article.category ? -1 : 0
    )
    .slice(0, 3);

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://findnow.co.kr";
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: article.title,
    description: article.summary,
    ...(figure && { image: `${siteUrl}${figure.src}` }),
    datePublished: article.publishedAt,
    dateModified: article.updatedAt,
    author: {
      "@type": "Organization",
      name: "찾아줘 (FindNow)",
      url: siteUrl,
    },
    publisher: {
      "@type": "Organization",
      name: "찾아줘 (FindNow)",
      url: siteUrl,
    },
    mainEntityOfPage: `${siteUrl}/insights/${article.slug}`,
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {showAds && ADSENSE_CLIENT && (
        <Script
          src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT}`}
          strategy="afterInteractive"
          crossOrigin="anonymous"
        />
      )}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3.5 sm:px-6">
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
            <span className="text-slate-300">/</span>
            <Link
              href="/insights"
              className="text-sm font-bold text-slate-600 hover:text-blue-600"
            >
              부동산 가이드
            </Link>
          </div>
          <Link
            href="/insights"
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            전체 목록
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-12">
        <article className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-10">
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <Link
              href={`/insights?category=${encodeURIComponent(article.category)}`}
              className="rounded-full bg-blue-50 px-3 py-1 font-bold text-blue-700 hover:bg-blue-100"
            >
              {article.category}
            </Link>
            <span className="text-slate-400">·</span>
            <Link href="/about" className="font-semibold text-slate-600 hover:underline">찾아줘</Link>
            <time dateTime={article.publishedAt} className="text-slate-500">발행 {article.publishedAt}</time>
            {article.updatedAt !== article.publishedAt && (
              <time dateTime={article.updatedAt} className="text-slate-500">수정 {article.updatedAt}</time>
            )}
            <span className="text-slate-400">·</span>
            <span className="text-slate-500">약 {article.readMinutes}분 읽기</span>
          </div>

          <h1 className="mt-4 text-2xl font-black leading-tight tracking-tight text-slate-900 sm:text-3xl">
            {article.title}
          </h1>

          <p className="mt-4 text-base leading-relaxed text-slate-600">
            {article.summary}
          </p>

          {images[0] && (
            <figure className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-slate-100">
              <img
                src={images[0].src}
                alt={images[0].alt}
                className="max-h-[380px] w-full object-cover"
              />
              {images[0].caption && (
                <figcaption className="border-t border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-500">
                  {images[0].caption}
                </figcaption>
              )}
            </figure>
          )}

          <section
            aria-label="핵심 요약"
            className="mt-6 rounded-2xl border border-blue-100 bg-blue-50/60 p-5"
          >
            <h2 className="text-sm font-extrabold text-blue-900">
              핵심 요약 포인트
            </h2>
            <ul className="mt-3 space-y-2 text-sm leading-relaxed text-slate-700">
              {article.keyTakeaways.map((point) => (
                <li key={point} className="flex items-start gap-2">
                  <span className="mt-1 text-blue-600">•</span>
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          </section>

          <div className="mt-8 space-y-8 border-t border-slate-100 pt-8">
            {article.sections.map((section, idx) => (
              <section key={section.heading}>
                <h2 className="text-xl font-extrabold text-slate-900">
                  {section.heading}
                </h2>
                <div className="mt-3 space-y-4 text-[15px] leading-7 text-slate-700">
                  {section.paragraphs.map((paragraph) => (
                    <p key={paragraph}>{paragraph}</p>
                  ))}
                </div>
                {figure?.section === idx && (
                  <figure className="mx-auto mt-6 max-w-lg overflow-hidden rounded-2xl border border-slate-200">
                    <img src={figure.src} alt={figure.alt} width={figure.width} height={figure.height} className="h-auto w-full" loading="lazy" />
                    <figcaption className="border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs leading-5 text-slate-600 break-keep">{figure.caption}</figcaption>
                  </figure>
                )}
                {section.table && <ArticleTable table={section.table} />}
                {section.bullets && section.bullets.length > 0 && (
                  <ul className="mt-4 space-y-2 rounded-xl bg-slate-50 p-4 text-sm leading-relaxed text-slate-700">
                    {section.bullets.map((bullet) => (
                      <li key={bullet} className="flex items-start gap-2">
                        <span className="font-bold text-slate-400">✓</span>
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {idx === 0 && !figure && images[1] && (
                  <figure className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-slate-100">
                    <img
                      src={images[1].src}
                      alt={images[1].alt}
                      className="max-h-[360px] w-full object-cover"
                      loading="lazy"
                    />
                    {images[1].caption && (
                      <figcaption className="border-t border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-500">
                        {images[1].caption}
                      </figcaption>
                    )}
                  </figure>
                )}
              </section>
            ))}
          </div>

          <ArticleFooter article={article} />

          <section className="mt-6 rounded-2xl border border-slate-200 bg-slate-900 p-6 text-white">
            <p className="text-xs font-bold text-blue-300">FINDNOW DATA TOOL</p>
            <h2 className="mt-1 text-lg font-extrabold">
              {article.relatedTool.label}
            </h2>
            <p className="mt-1.5 text-sm text-slate-300">
              {article.relatedTool.description}
            </p>
            <Link
              href={article.relatedTool.href}
              className="mt-4 inline-flex items-center rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-blue-500"
            >
              바로 확인하기 →
            </Link>
          </section>
        </article>

        <section className="mt-10" aria-label="함께 읽으면 좋은 가이드">
          <h2 className="text-lg font-extrabold text-slate-900">
            함께 읽으면 좋은 가이드
          </h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            {relatedArticles.map((related) => (
              <Link
                key={related.slug}
                href={`/insights/${related.slug}`}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition-shadow hover:shadow-md"
              >
                <span className="text-[11px] font-bold text-blue-600">
                  {related.category}
                </span>
                <h3 className="mt-1.5 line-clamp-2 text-sm font-extrabold leading-snug text-slate-900">
                  {related.title}
                </h3>
                <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-slate-500">
                  {related.summary}
                </p>
              </Link>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
