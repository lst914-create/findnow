import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { findGlossaryEntry, GLOSSARY, GLOSSARY_UPDATED, relatedGlossary } from "@/data/glossary";
import { SITE_URL } from "@/lib/site";
import { NOINDEX } from "@/lib/indexability";
import GlossaryHeader from "../GlossaryHeader";

export function generateStaticParams() {
  return GLOSSARY.map((entry) => ({ slug: entry.slug }));
}

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const entry = findGlossaryEntry((await params).slug);
  if (!entry) return { title: "용어를 찾을 수 없습니다" };
  return {
    title: `${entry.term} 뜻 — 부동산 용어사전`,
    description: `${entry.term}: ${entry.short}. ${entry.paragraphs[0] ?? ""}`.slice(0, 160),
    // 한 용어당 몇 문장뿐이라 검색 결과에는 사전 목록만 내보낸다
    ...NOINDEX,
    alternates: { canonical: `/insights/glossary/${encodeURIComponent(entry.slug)}` },
  };
}

export default async function GlossaryTermPage({ params }: Props) {
  const entry = findGlossaryEntry((await params).slug);
  if (!entry) notFound();

  const related = relatedGlossary(entry);
  const [lead, ...rest] = entry.paragraphs;
  const url = `${SITE_URL}/insights/glossary/${encodeURIComponent(entry.slug)}`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "DefinedTerm",
    name: entry.term,
    description: entry.short,
    url,
    inDefinedTermSet: {
      "@type": "DefinedTermSet",
      name: "찾아줘 부동산 용어사전",
      url: `${SITE_URL}/insights/glossary`,
    },
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <GlossaryHeader />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
        <Link href="/insights/glossary" className="text-sm font-bold text-slate-500 hover:text-blue-600">
          ‹ 사전 목록
        </Link>

        <article className="mt-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-10">
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
            <span className="rounded-full bg-blue-600 px-2.5 py-1 text-white">사전</span>
            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-600">{entry.category}</span>
            <span className="text-slate-400">{GLOSSARY_UPDATED.replace(/-/g, ".")}</span>
          </div>

          <h1 className="mt-4 text-3xl font-black tracking-tight text-slate-900 sm:text-4xl">{entry.term}</h1>
          <p className="mt-3 text-base leading-relaxed text-slate-600 sm:text-lg">{entry.short}</p>

          {lead && (
            <p className="mt-8 border-l-4 border-blue-600 pl-4 text-base font-bold leading-relaxed text-slate-900 sm:text-lg">
              {lead}
            </p>
          )}
          {rest.map((paragraph, index) => (
            <p key={index} className="mt-5 text-[15px] leading-8 text-slate-700 sm:text-base">
              {paragraph}
            </p>
          ))}

          <p className="mt-10 border-t border-slate-100 pt-4 text-xs text-slate-400">
            최종 개정 {GLOSSARY_UPDATED.replace(/-/g, ".")} · 세율·한도 같은 수치는 자주 바뀌므로 거래 전 관계 기관에서 최신 기준을 확인하세요.
          </p>
        </article>

        {related.length > 0 && (
          <section className="mt-8">
            <h2 className="text-lg font-black text-slate-900">함께 보면 좋은 용어</h2>
            <ul className="mt-3 grid gap-3 sm:grid-cols-2">
              {related.map((item) => (
                <li key={item.slug}>
                  <Link
                    href={`/insights/glossary/${encodeURIComponent(item.slug)}`}
                    className="block h-full rounded-2xl border border-slate-200 bg-white p-4 transition-shadow hover:shadow-md"
                  >
                    <p className="font-extrabold text-slate-900">{item.term}</p>
                    <p className="mt-1 text-sm leading-relaxed text-slate-600">{item.short}</p>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </div>
  );
}
