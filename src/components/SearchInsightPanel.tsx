"use client";

import Link from "next/link";
import type { SearchExplanation } from "@/lib/unifiedSearch";

const TONE = {
  match: { ring: "ring-emerald-200", chip: "bg-emerald-100 text-emerald-800", dot: "bg-emerald-500", label: "조건 일치" },
  relaxed: { ring: "ring-amber-200", chip: "bg-amber-100 text-amber-800", dot: "bg-amber-500", label: "대안 제시" },
  empty: { ring: "ring-rose-200", chip: "bg-rose-100 text-rose-700", dot: "bg-rose-500", label: "결과 없음" },
  info: { ring: "ring-indigo-200", chip: "bg-indigo-100 text-indigo-800", dot: "bg-indigo-500", label: "검색 완료" },
} as const;

/** 검색어를 어떻게 이해했고, 어떤 순서로 좁혀서 이 결과가 나왔는지 보여주는 카드. */
export default function SearchInsightPanel({ explanation, onSearch }: { explanation: SearchExplanation; onSearch?: (query: string) => void }) {
  const { focus, funnel, verdict, suggestions, priceSource, highlights = [] } = explanation;
  const tone = TONE[verdict.tone];
  const top = Math.max(1, ...funnel.map((f) => f.count));

  return (
    <section aria-label="검색 결과 설명" className={`@container relative overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ${tone.ring}`}>
      <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-gradient-to-br from-indigo-100 to-sky-50 blur-2xl" />
      <div className="relative p-5 @2xl:p-7">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-3 py-1 text-[11px] font-black tracking-wide text-white">🧭 이렇게 찾았어요</span>
          <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-extrabold ${tone.chip}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} />{tone.label}
          </span>
        </div>
        <h3 className="mt-3 text-lg font-black tracking-tight text-slate-900 @2xl:text-xl">{verdict.title}</h3>
        <p className="mt-1 max-w-3xl break-keep text-sm leading-relaxed text-slate-600">{verdict.message}</p>

        <div className="mt-5 grid gap-5 @5xl:grid-cols-[1.1fr_0.9fr]">
          <div>
            <p className="mb-2 text-[11px] font-black uppercase tracking-widest text-slate-400">검색어에서 읽은 조건</p>
            <div className="grid gap-2 @2xl:grid-cols-2">
              {focus.map((f) => (
                <div key={f.key} className="flex items-start gap-3 rounded-2xl border border-slate-100 bg-slate-50/80 p-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-lg shadow-sm">{f.icon}</span>
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold text-slate-400">{f.label}</p>
                    <p className="break-keep text-sm font-black text-slate-900">{f.value}</p>
                    {f.note && <p className="mt-0.5 break-keep text-[11px] leading-snug text-slate-500">{f.note}</p>}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {funnel.length > 0 && (
            <div>
              <p className="mb-2 text-[11px] font-black uppercase tracking-widest text-slate-400">단계별로 좁힌 결과</p>
              <ol className="space-y-2">
                {funnel.map((step, i) => {
                  const last = i === funnel.length - 1;
                  return (
                    <li key={step.label} className="rounded-2xl border border-slate-100 bg-white p-3">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="flex items-center gap-2 text-xs font-bold text-slate-600">
                          <span className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-black ${last ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-500"}`}>{i + 1}</span>
                          {step.label}
                        </span>
                        <span className={`text-base font-black tabular-nums ${last && step.count === 0 ? "text-rose-600" : "text-slate-900"}`}>{step.count.toLocaleString()}<span className="ml-0.5 text-xs font-bold text-slate-400">곳</span></span>
                      </div>
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
                        <div className={`h-full rounded-full ${last ? (step.count ? "bg-gradient-to-r from-indigo-500 to-sky-400" : "bg-rose-300") : "bg-slate-300"}`} style={{ width: `${step.count ? Math.max(4, (step.count / top) * 100) : 100}%` }} />
                      </div>
                      {step.note && <p className="mt-1 text-[11px] text-slate-400">{step.note}</p>}
                    </li>
                  );
                })}
              </ol>
            </div>
          )}
        </div>

        {highlights.length > 0 && (
          <div className="mt-5">
            <p className="mb-2 text-[11px] font-black uppercase tracking-widest text-slate-400">결과에서 눈여겨볼 단지</p>
            <div className="grid gap-2 @2xl:grid-cols-2 @5xl:grid-cols-4">
              {highlights.map((h) => (
                <Link key={h.label} href={`/apt/${encodeURIComponent(h.id)}`}
                  className="group rounded-2xl border border-slate-100 bg-gradient-to-br from-white to-slate-50 p-3 transition hover:border-indigo-200 hover:shadow-sm">
                  <p className="flex items-center gap-1.5 text-[11px] font-bold text-slate-400"><span className="text-sm">{h.icon}</span>{h.label}</p>
                  <p className="mt-1 truncate text-sm font-black text-slate-900 group-hover:text-indigo-700">{h.name}</p>
                  <p className="mt-0.5 break-keep text-[11px] font-semibold text-slate-500">{h.detail}</p>
                </Link>
              ))}
            </div>
          </div>
        )}

        {(suggestions.length > 0 || priceSource) && (
          <div className="mt-5 flex flex-col gap-3 border-t border-slate-100 pt-4 @2xl:flex-row @2xl:items-center @2xl:justify-between">
            {suggestions.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-slate-500">이렇게 다시 찾아보세요</span>
                {suggestions.map((sg) => (
                  <button key={sg.query} type="button" onClick={() => onSearch?.(sg.query)} disabled={!onSearch}
                    className="rounded-full border border-indigo-200 bg-indigo-50 px-3.5 py-1.5 text-xs font-extrabold text-indigo-700 transition hover:border-indigo-400 hover:bg-indigo-100 disabled:opacity-50">
                    {sg.label} →
                  </button>
                ))}
              </div>
            ) : <span />}
            {priceSource && <p className="text-[11px] text-slate-400">가격 기준: {priceSource === "실거래" ? "국토교통부 실거래 최근 5년 대표가" : "단지 정보의 가격 (실거래 조회 실패)"}</p>}
          </div>
        )}
      </div>
    </section>
  );
}
