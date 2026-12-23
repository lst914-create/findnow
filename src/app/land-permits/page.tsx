import type { Metadata } from "next";
import Link from "next/link";
import { getR2JsonObject } from "@/lib/r2TransactionArchive";
import { LAND_PERMITS_KEY, summarizeLandPermits, type LandPermitSnapshot, type LandPermitSummary } from "@/lib/landPermits";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "토지거래허가(토허제) 현황 — 서울 자치구별·아파트별 월별 승인 건수",
  description:
    "서울 25개 자치구의 토지거래허가(토허제) 승인 건수를 월별로 확인하세요. 자치구별 추이와 아파트 단지별 승인 건수를 매일 갱신합니다.",
  alternates: { canonical: "/land-permits" },
};

let memory: { at: number; data: LandPermitSnapshot | null } | null = null;

async function loadSnapshot(): Promise<LandPermitSnapshot | null> {
  if (memory && Date.now() - memory.at < 10 * 60 * 1000) return memory.data;
  const data = await getR2JsonObject<LandPermitSnapshot | null>(LAND_PERMITS_KEY, null).catch(() => null);
  memory = { at: Date.now(), data };
  return data;
}

const n = (v: number) => v.toLocaleString("ko-KR");
const monthNo = (ym: string) => Number(ym.slice(5));

function Bars({ months, values, height = 64, partial }: { months: string[]; values: number[]; height?: number; partial?: string | null }) {
  const max = Math.max(1, ...values);
  const peak = values.indexOf(Math.max(...values));
  return (
    <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${Math.max(months.length, 1)}, minmax(0, 1fr))` }}>
      {months.map((m, i) => (
        <div key={m} className="flex flex-col items-center">
          <div className="flex w-full items-end justify-center" style={{ height }}>
            <div
              className={`w-full max-w-7 rounded-t-md ${i === peak && values[i] > 0 ? "bg-amber-400" : "bg-blue-500"}`}
              style={{ height: `${Math.max(values[i] ? 4 : 0, (values[i] / max) * height)}px` }}
              title={`${monthNo(m)}월 ${n(values[i])}건`}
            />
          </div>
          <span className={`mt-1 text-[11px] font-bold tabular-nums ${i === peak && values[i] > 0 ? "text-amber-600" : "text-slate-700"}`}>{n(values[i])}</span>
          <span className="text-[10px] text-slate-400">{monthNo(m)}월{m === partial ? "*" : ""}</span>
        </div>
      ))}
    </div>
  );
}

function GuCard({ g, months, partial }: { g: LandPermitSummary["districts"][number]; months: string[]; partial: string | null }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-lg font-black text-slate-900">
          {g.gu}
          {g.peakMonth && <span className="ml-2 text-xs font-bold text-slate-400">최다 <b className="text-rose-500">{monthNo(g.peakMonth)}월</b></span>}
        </h3>
        <p className="text-sm text-slate-500">
          허가 <b className="text-xl font-black text-slate-900">{n(g.total)}</b>건
        </p>
      </div>
      <p className="mt-0.5 text-[11px] text-slate-400">
        아파트 {n(g.apt)} · 주거용 {n(g.residential)}
        {g.deny ? ` · 불허가 ${n(g.deny)}` : ""}
        {g.withdraw ? ` · 취하 ${n(g.withdraw)}` : ""}
        {g.cancel ? ` · 취소 ${n(g.cancel)}` : ""}
      </p>
      <div className="mt-4">
        <Bars months={months} values={months.map((m) => g.monthly[m]?.permit || 0)} partial={partial} />
      </div>
      {g.complexes.length > 0 && (
        <details className="group mt-4 rounded-xl border border-blue-100 bg-blue-50/50">
          <summary className="cursor-pointer list-none px-4 py-2.5 text-center text-sm font-bold text-blue-700">
            아파트별 보기 ({n(g.complexes.length)}개 단지) <span className="inline-block transition-transform group-open:rotate-180">▾</span>
          </summary>
          <div className="max-h-[420px] overflow-auto border-t border-blue-100 bg-white">
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-slate-50 text-slate-500">
                <tr>
                  <th className="sticky left-0 z-10 bg-slate-50 px-3 py-2 text-left font-bold">단지</th>
                  <th className="whitespace-nowrap px-2 py-2 text-right font-bold">합계</th>
                  {months.map((m) => (
                    <th key={m} className="whitespace-nowrap px-1.5 py-2 text-right font-semibold">{monthNo(m)}월</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {g.complexes.map((c) => (
                  <tr key={c.id}>
                    <td className="sticky left-0 max-w-[11rem] bg-white px-3 py-2">
                      <Link href={`/apt/${c.id}`} className="block truncate font-bold text-slate-800 hover:text-blue-700 hover:underline" title={c.name}>{c.name}</Link>
                      <span className="block text-[10px] text-slate-400">{c.dong}</span>
                    </td>
                    <td className="px-2 py-2 text-right font-black tabular-nums text-blue-700">{n(c.total)}</td>
                    {months.map((m) => (
                      <td key={m} className="px-1.5 py-2 text-right tabular-nums text-slate-600">{c.monthly[m] || ""}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </section>
  );
}

export default async function LandPermitsPage({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const { year } = await searchParams;
  const snap = await loadSnapshot();
  const data = snap ? summarizeLandPermits(snap, year) : null;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3.5 sm:px-6">
          <Link href="/" className="flex items-center gap-2 text-lg font-black tracking-tight text-slate-900">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-600 text-sm font-black text-white">F</span>
            <span>찾아줘</span>
          </Link>
          <nav aria-label="주요 서비스 이동" className="flex items-center gap-3 text-xs font-semibold text-slate-600 sm:gap-5 sm:text-sm">
            <Link href="/rankings" className="hover:text-blue-600">실거래 순위</Link>
            <Link href="/market-sentiment" className="hover:text-blue-600">매수 심리</Link>
            <Link href="/news" className="hover:text-blue-600">부동산뉴스</Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
        <h1 className="text-2xl font-black tracking-tight sm:text-3xl">토지거래허가(토허제) 현황</h1>
        <p className="mt-2 text-sm text-slate-500 break-keep">
          서울 전역이 토지거래허가구역으로 지정된 뒤(2025년 10월~) 자치구별로 승인된 토지거래허가 건수입니다. 매일 갱신하며, 허가 필지의 지번이 아파트 단지와 같으면 단지별로도 묶어 보여 줍니다.
        </p>

        {!data ? (
          <p className="mt-10 rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
            토지거래허가 자료를 준비하고 있어요. 잠시 후 다시 확인해 주세요.
          </p>
        ) : (
          <>
            <div className="mt-6 grid grid-cols-3 gap-2 sm:gap-3">
              {[
                { label: `${data.year}년 서울 허가 (전체)`, value: data.total },
                { label: "아파트", value: data.apt },
                { label: "불허가", value: data.deny },
              ].map((s) => (
                <div key={s.label} className="rounded-2xl border border-slate-200 bg-white px-3 py-4 text-center shadow-sm">
                  <p className="text-xl font-black tabular-nums sm:text-2xl">{n(s.value)}</p>
                  <p className="mt-1 text-[11px] font-semibold text-slate-500 sm:text-xs">{s.label}</p>
                </div>
              ))}
            </div>

            <p className="mt-2 text-[11px] leading-relaxed text-slate-500 break-keep">
              &apos;전체&apos;는 아파트 외에 단독·다세대 등 기존 허가구역(재개발 후보지 등)의 허가까지 모두 포함합니다. 서울시가 발표하는 월별 수치는 아파트 기준이라 &apos;아파트&apos; 건수와 비교하면 됩니다.
              {data.partialMonth ? ` ${monthNo(data.partialMonth)}월*은 아직 집계 중인 달입니다.` : ""}
            </p>

            {data.years.length > 1 && (
              <nav aria-label="연도 선택" className="mt-4 flex gap-2">
                {data.years.map((y) => (
                  <Link
                    key={y}
                    href={`/land-permits?year=${y}`}
                    className={`rounded-xl px-4 py-2 text-sm font-bold ${y === data.year ? "bg-slate-900 text-white" : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}
                  >
                    {y}년
                  </Link>
                ))}
              </nav>
            )}

            <section className="mt-4 rounded-2xl bg-gradient-to-br from-slate-900 to-blue-950 p-5 text-white shadow-lg sm:p-6">
              <p className="text-sm font-semibold text-blue-200">{data.year}년 서울 전체 월별 허가</p>
              <p className="mt-1 text-3xl font-black tabular-nums">
                {n(data.total)}
                <span className="ml-1 text-base font-bold">건</span>
              </p>
              <div className="mt-4 [&_span]:!text-blue-100">
                <Bars months={data.months} values={data.months.map((m) => data.monthly[m].permit)} height={90} partial={data.partialMonth} />
              </div>
            </section>

            <h2 className="mt-10 text-xl font-black">자치구별 승인 현황</h2>
            <p className="mt-1 text-xs text-slate-500">허가 건수가 많은 구부터 보여 줍니다. &apos;아파트별 보기&apos;를 누르면 단지별 월별 건수를 볼 수 있어요.</p>
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              {data.districts.map((g) => (
                <GuCard key={g.gu} g={g} months={data.months} partial={data.partialMonth} />
              ))}
            </div>

            <section className="mt-10 rounded-2xl border border-slate-200 bg-white p-5 text-xs leading-relaxed text-slate-500">
              <h2 className="text-sm font-black text-slate-800">자료 안내</h2>
              <ul className="mt-2 list-disc space-y-1 pl-4 break-keep">
                <li>
                  출처: 서울부동산정보광장{" "}
                  <a href={data.sourceUrl} target="_blank" rel="noopener noreferrer" className="font-bold text-blue-600 hover:underline">
                    토지거래허가 내역 조회
                  </a>
                  (한국토지정보시스템). 처리일 기준으로 집계하며, 최근 3개월은 매일 다시 받아 정정분을 반영합니다.
                </li>
                <li>&apos;허가&apos;는 해당 월에 허가 처리된 필지 수입니다. 불허가·취하·취소 건은 허가에 넣지 않고 따로 셉니다. 신청일이 아니라 처리일 기준이라 서울시 &apos;신청&apos; 통계와는 한두 달씩 어긋날 수 있습니다.</li>
                <li>
                  &apos;아파트&apos;는 허가 필지 지번이 아파트 단지 대표 지번과 같은 경우입니다. 여러 필지에 걸친 단지는 대표 지번이 아닌 필지 허가가 빠질 수 있어 실제보다 조금 적게 나올 수 있습니다(서울시 발표 아파트 처리 건수와 1% 안팎 차이).
                </li>
                <li>마지막 갱신: {new Date(data.generatedAt).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })}</li>
              </ul>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
