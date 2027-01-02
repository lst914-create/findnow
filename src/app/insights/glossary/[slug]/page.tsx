import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { findGlossaryEntry, GLOSSARY, GLOSSARY_UPDATED, relatedGlossary } from "@/data/glossary";
import { GLOSSARY_GUIDES, GUIDES_UPDATED, type GlossaryGuide } from "@/data/glossaryGuides";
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
  const guide = GLOSSARY_GUIDES[entry.slug];
  const canonical = `/insights/glossary/${encodeURIComponent(entry.slug)}`;
  if (guide) return { title: guide.title, description: guide.description, alternates: { canonical } };
  return {
    title: `${entry.term} 뜻 — 부동산 용어사전`,
    description: `${entry.term}: ${entry.short}. ${entry.paragraphs[0] ?? ""}`.slice(0, 160),
    // 몇 문장뿐인 용어는 검색 결과에 내보내지 않는다. 길게 쓴 용어(glossaryGuides)만 내보낸다
    ...NOINDEX,
    alternates: { canonical },
  };
}

function GuideBody({ guide }: { guide: GlossaryGuide }) {
  return (
    <>
      <p className="mt-8 border-l-4 border-blue-600 pl-4 text-base font-bold leading-relaxed text-slate-900 sm:text-lg">{guide.lead}</p>
      {guide.sections.map((section) => (
        <section key={section.heading} className="mt-10">
          <h2 className="text-lg font-black text-slate-900 sm:text-xl">{section.heading}</h2>
          {section.paragraphs?.map((text) => <p key={text} className="mt-3 text-[15px] leading-8 text-slate-700 sm:text-base">{text}</p>)}
          {section.table && (
            <div className="mt-4 overflow-x-auto rounded-2xl border border-slate-200">
              <table className="w-full text-left text-[13px] leading-relaxed sm:text-sm">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>{section.table.head.map((cell, index) => <th key={index} scope="col" className="px-2.5 py-2.5 font-bold sm:px-4">{cell}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {section.table.rows.map((row) => (
                    <tr key={row[0]}>
                      <th scope="row" className="whitespace-nowrap px-2.5 py-2.5 font-bold text-slate-900 sm:px-4">{row[0]}</th>
                      {row.slice(1).map((cell, index) => <td key={index} className={`px-2.5 py-2.5 text-slate-700 sm:px-4 ${/^\d/.test(cell) ? "whitespace-nowrap" : ""}`}>{cell}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {section.list && (
            <ul className="mt-3 list-disc space-y-2 pl-5 text-[15px] leading-7 text-slate-700 marker:text-blue-500 sm:text-base">
              {section.list.map((text) => <li key={text}>{text}</li>)}
            </ul>
          )}
        </section>
      ))}
      {guide.note && <p className="mt-8 rounded-2xl bg-slate-50 px-4 py-3 text-xs leading-relaxed text-slate-500">{guide.note}</p>}
      {guide.links && (
        <div className="mt-6 flex flex-wrap gap-2">
          {guide.links.map((link) => <Link key={link.href} href={link.href} className="rounded-xl bg-blue-50 px-4 py-2.5 text-sm font-bold text-blue-700 hover:bg-blue-100">{link.label} →</Link>)}
        </div>
      )}
    </>
  );
}

export default async function GlossaryTermPage({ params }: Props) {
  const entry = findGlossaryEntry((await params).slug);
  if (!entry) notFound();

  const guide = GLOSSARY_GUIDES[entry.slug];
  const updated = (guide ? GUIDES_UPDATED : GLOSSARY_UPDATED).replace(/-/g, ".");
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
            <span className="text-slate-400">{updated}</span>
          </div>

          <h1 className="mt-4 text-3xl font-black tracking-tight text-slate-900 sm:text-4xl">{entry.term}{guide && " 뜻"}</h1>
          <p className="mt-3 text-base leading-relaxed text-slate-600 sm:text-lg">{entry.short}</p>

          {guide ? <GuideBody guide={guide} /> : lead && (
            <p className="mt-8 border-l-4 border-blue-600 pl-4 text-base font-bold leading-relaxed text-slate-900 sm:text-lg">
              {lead}
            </p>
          )}
          {!guide && rest.map((paragraph, index) => (
            <p key={index} className="mt-5 text-[15px] leading-8 text-slate-700 sm:text-base">
              {paragraph}
            </p>
          ))}

          <p className="mt-10 border-t border-slate-100 pt-4 text-xs text-slate-400">
            최종 개정 {updated} · 세율·한도 같은 수치는 자주 바뀌므로 거래 전 관계 기관에서 최신 기준을 확인하세요.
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
