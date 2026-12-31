import Link from "next/link";
import { REGIONS, getRegionPrices, lastDealDate, type RegionPrices } from "@/lib/aptIndex";
import { byReportedPrice, priceOrderLabel } from "@/lib/regionPriceOrder";
import { areaText, dotDate, manwonText } from "@/lib/aptSummaryTypes";

const PAGE_SIZE = 50;

export default async function ProvinceResults({ sido, page }: { sido: string; page: number }) {
  const regions = REGIONS.filter(r => r.sido === sido);
  const prices: RegionPrices = {};
  const missing: string[] = [];
  // 시군구별 캐시를 공유하고 한 지역의 조회 실패가 전체 목록을 막지 않도록 한다.
  for (let i = 0; i < regions.length; i += 6) {
    await Promise.all(regions.slice(i, i + 6).map(async region => {
      try {
        Object.assign(prices, await getRegionPrices(region.codes));
      } catch {
        missing.push(region.name);
      }
    }));
  }

  const results = regions.flatMap(r => r.apts).filter(a => lastDealDate(prices[a.id])).sort(byReportedPrice(prices));
  const pages = Math.ceil(results.length / PAGE_SIZE);
  const current = Number.isInteger(page) && page > 0 && page <= pages ? page : 1;
  const start = (current - 1) * PAGE_SIZE;
  const href = (n: number) => `/apt?sido=${encodeURIComponent(sido)}&page=${n}#results`;

  return (
    <section id="results" className="mt-6 scroll-mt-20 rounded-2xl border border-slate-200 bg-white p-5">
      <h2 className="text-lg font-black">{sido} 전체 · 최근 5년 거래 단지 {results.length.toLocaleString("ko-KR")}곳</h2>
      <p className="mt-1 text-xs font-semibold text-indigo-700">{priceOrderLabel}</p>
      {missing.length > 0 && <p role="alert" className="mt-3 text-sm text-amber-800">
        다음 지역의 가격을 불러오지 못했습니다. {missing.join(", ")}
      </p>}
      <ul className="mt-3 divide-y divide-slate-100">
        {results.slice(start, start + PAGE_SIZE).map(apt => {
          const price = prices[apt.id];
          const deal = price?.sale ?? price?.jeonse;
          return (
            <li key={apt.id}>
              <Link prefetch={false} href={`/apt/${encodeURIComponent(apt.id)}`} className="block py-3 text-sm hover:text-blue-700">
                <span className="block text-xs text-slate-500">{apt.region} {apt.district}</span>
                <strong className="block my-1">{apt.name}</strong>
                {deal ? <>
                  <strong className={price?.sale ? "text-blue-600" : "text-emerald-700"}>
                    {price?.sale ? "매매" : "전세"} {manwonText(deal.amount)}
                  </strong>{" "}
                  <span className="text-xs text-slate-600">({areaText(deal.areaSqm)}, {dotDate(deal.dealDate)})</span>
                </> : "매매·전세 거래 없음"}
              </Link>
            </li>
          );
        })}
      </ul>
      {pages > 1 && <nav aria-label="거래 단지 페이지" className="mt-4 flex items-center justify-between text-sm font-bold text-indigo-700">
        {current > 1 ? <Link prefetch={false} className="p-3" href={href(current - 1)}>← 이전</Link> : <span />}
        <span>{current} / {pages}</span>
        {current < pages ? <Link prefetch={false} className="p-3" href={href(current + 1)}>다음 →</Link> : <span />}
      </nav>}
    </section>
  );
}
