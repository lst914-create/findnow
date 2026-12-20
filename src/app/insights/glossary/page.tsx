import type { Metadata } from "next";
import Link from "next/link";
import { GLOSSARY, GLOSSARY_INITIALS, GLOSSARY_UPDATED } from "@/data/glossary";
import GlossaryHeader from "./GlossaryHeader";

export const metadata: Metadata = {
  title: "부동산 용어사전 — 계약·대출·세금·청약·재개발 용어 정리",
  description:
    "LTV·DSR, 확정일자, 대항력, 분양가상한제, 비례율, 말소기준권리까지 계약 전에 막히는 부동산 용어 400여 개를 한 줄 정의와 쉬운 설명으로 정리했습니다.",
  alternates: { canonical: "/insights/glossary" },
};

function normalize(value: string) {
  return value.replace(/\s+/g, "").toLowerCase();
}

export default async function GlossaryPage({
  searchParams,
}: {
  searchParams: Promise<{ ch?: string; q?: string }>;
}) {
  const { ch, q } = await searchParams;
  const activeInitial = ch && GLOSSARY_INITIALS.includes(ch) ? ch : null;
  const query = (q ?? "").trim().slice(0, 40);
  const needle = normalize(query);

  const entries = GLOSSARY.filter((entry) => {
    if (activeInitial && entry.initial !== activeInitial) return false;
    if (needle && !normalize(entry.term).includes(needle) && !normalize(entry.short).includes(needle)) return false;
    return true;
  });

  const tabHref = (initial: string | null) => {
    const params = new URLSearchParams();
    if (initial) params.set("ch", initial);
    if (query) params.set("q", query);
    const qs = params.toString();
    return qs ? `/insights/glossary?${qs}` : "/insights/glossary";
  };

  const tabClass = (active: boolean) =>
    `min-w-[2.5rem] rounded-full border px-3 py-1.5 text-center text-xs font-bold transition-colors sm:text-sm ${
      active
        ? "border-slate-900 bg-slate-900 text-white"
        : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900"
    }`;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <GlossaryHeader />

      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-12">
        <Link href="/insights" className="text-xs font-bold text-slate-500 hover:text-blue-600">
          ‹ 부동산 가이드
        </Link>

        <section className="mt-3">
          <p className="text-xs font-extrabold tracking-widest text-blue-600">WIKI</p>
          <h1 className="mt-1 text-3xl font-black tracking-tight text-slate-900 sm:text-4xl">부동산 용어사전</h1>
          <p className="mt-2 text-sm text-slate-600 sm:text-base">
            계약·대출·세금·청약·재개발에서 막히는 용어를 한 줄로 정의하고 쉽게 풀었습니다.
          </p>
        </section>

        <form action="/insights/glossary" className="mt-6 flex gap-2" role="search">
          {activeInitial && <input type="hidden" name="ch" value={activeInitial} />}
          <input
            type="search"
            name="q"
            defaultValue={query}
            placeholder="용어 검색 (예: 확정일자, DSR)"
            className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm outline-none focus:border-blue-500"
          />
          <button type="submit" className="shrink-0 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white hover:bg-slate-700">
            검색
          </button>
        </form>

        <nav aria-label="초성으로 찾기" className="mt-4 flex flex-wrap gap-1.5">
          <Link href={tabHref(null)} className={tabClass(!activeInitial)}>
            전체
          </Link>
          {GLOSSARY_INITIALS.map((initial) => (
            <Link key={initial} href={tabHref(initial)} className={tabClass(activeInitial === initial)}>
              {initial}
            </Link>
          ))}
        </nav>

        <p className="mt-6 text-xs font-semibold text-slate-500">
          {query ? `'${query}' 검색 결과 ` : ""}
          {entries.length.toLocaleString()}개 용어
        </p>

        {entries.length === 0 ? (
          <div className="mt-3 rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            찾는 용어가 없어요. 다른 단어로 검색하거나 초성 탭을 눌러 보세요.
          </div>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
            {entries.map((entry) => (
              <li key={entry.slug}>
                <Link
                  href={`/insights/glossary/${encodeURIComponent(entry.slug)}`}
                  className="flex items-start justify-between gap-4 px-5 py-4 transition-colors hover:bg-slate-50"
                >
                  <div className="min-w-0">
                    <p className="text-base font-extrabold text-slate-900">{entry.term}</p>
                    <p className="mt-1 text-sm leading-relaxed text-slate-600">{entry.short}</p>
                  </div>
                  <span className="mt-0.5 shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-500">
                    {entry.category}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}

        <p className="mt-6 text-xs text-slate-400">
          최종 정리 {GLOSSARY_UPDATED.replace(/-/g, ".")} · 세율·한도 같은 수치는 자주 바뀌므로 거래 전 관계 기관에서 최신 기준을 확인하세요.
        </p>
      </main>
    </div>
  );
}
