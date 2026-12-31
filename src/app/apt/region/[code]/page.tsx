import { byReportedPrice, priceOrderLabel } from "@/lib/regionPriceOrder";
import SearchTrail from "@/components/SearchTrail";
import {dongPath} from "@/lib/dongUrl";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import RegionHeader from "@/app/apt/RegionHeader";
import { findRegion, getRegionPrices, lastDealDate, type RegionPrices } from "@/lib/aptIndex";
import { retrySoon } from "@/lib/aptSummary";
import { areaText, dotDate, manwonText } from "@/lib/aptSummaryTypes";
import { pageMetadata } from "@/lib/seo";

interface PageProps {
  params: Promise<{ code: string }>;
}

// 첫 방문 때 만들고 하루 동안 CDN에 둔다 (단지 상세와 같은 방식)
export const revalidate = 86400;
export async function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const region = findRegion((await params).code);
  if (!region) return { title: "지역을 찾을 수 없습니다", robots: { index: false } };
  const place = region.name === region.sido ? region.sido : `${region.sido} ${region.name}`;
  return pageMetadata(
    `/apt/region/${region.code}`,
    `${place} 아파트 실거래가 — 동별 단지 목록`,
    `${place} 아파트 단지를 동별로 모았습니다. 단지마다 최근 매매·전세 실거래가와 세대수, 준공연도를 확인하세요.`,
  );
}

export default async function RegionApartmentsPage({ params }: PageProps) {
  const region = findRegion((await params).code);
  if (!region) notFound();
  const place = region.name === region.sido ? region.sido : `${region.sido} ${region.name}`;

  let prices: RegionPrices | null = null;
  try {
    prices = await getRegionPrices(region.codes);
  } catch (error) {
    console.error("[apt-region]", error instanceof Error ? error.message : error);
    await retrySoon();
  }

  // 최근 5년 거래가 없는 단지는 상세 페이지도 noindex라 목록에서 뺀다. 가격을 못 읽은 때에는 이름만 모두 보여 준다.
  const dongs = new Map<string, typeof region.apts>();
  for (const apt of region.apts) {
    if (prices && !lastDealDate(prices[apt.id])) continue;
    const dong = apt.district || "기타";
    const list = dongs.get(dong);
    if (list) list.push(apt);
    else dongs.set(dong, [apt]);
  }
  const sections = [...dongs].sort((a, b) => a[0].localeCompare(b[0], "ko"));
  const total = sections.reduce((sum, [, apts]) => sum + apts.length, 0);

  return (
    <div className="min-h-screen bg-slate-50 pb-24">
      <SearchTrail items={[["홈","/"],["지역별 아파트","/apt"],[place,"/apt/region/"+region.code]]}/>
      <RegionHeader trail={[{ href: "/", label: "홈" }, { href: "/apt", label: "지역별 아파트" }, { label: place }]} />
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <h1 className="text-2xl font-black text-slate-900">{place} 아파트 실거래가</h1>
        <p className="mt-2 text-xs font-semibold text-indigo-700">{priceOrderLabel}</p>
        <p className="mt-2 text-sm text-slate-600">
          {place}에서 최근 5년 안에 거래가 신고된 {total.toLocaleString()}개 단지예요. 가격은 국토교통부 실거래 신고 기준으로, 마지막 거래 전 1개월 평균입니다.
        </p>
        <nav aria-label="동 바로가기" className="mt-4 flex flex-wrap gap-2">
          {sections.map(([dong, apts]) => (
            <a key={dong} href={`#${encodeURIComponent(dong)}`} className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-blue-300 hover:text-blue-600">
              {dong} {apts.length}
            </a>
          ))}
        </nav>
        {sections.map(([dong, apts]) => (
          <section key={dong} id={dong} className="mt-6 scroll-mt-6 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
            <h2 className="text-base font-extrabold text-slate-900">{prices && dongPath(region.code,dong) ? <Link prefetch={false} href={dongPath(region.code,dong)}>{dong} 아파트 실거래가 →</Link> : dong+" 아파트"}</h2>
            <ul className="mt-2 divide-y divide-slate-100">
              {[...apts].sort(byReportedPrice(prices)).map((apt) => {
                const price = prices?.[apt.id];
                const facts = [
                  apt.household_count ? `${apt.household_count.toLocaleString()}세대` : null,
                  apt.built_year ? `${apt.built_year}년` : null,
                ].filter(Boolean).join(" · ");
                return (
                  <li key={apt.id}>
                    <Link prefetch={false} href={`/apt/${encodeURIComponent(apt.id)}`} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2.5 hover:text-blue-600">
                      <span className="text-sm font-bold text-slate-800">
                        {apt.name}
                        {facts && <span className="ml-2 text-xs font-medium text-slate-500">{facts}</span>}
                      </span>
                      <span className="text-xs text-slate-600">
                        {price?.sale ? <>매매 <strong className="text-blue-600">{manwonText(price.sale.amount)}</strong> ({areaText(price.sale.areaSqm)}, {dotDate(price.sale.dealDate)})</>
                          : price?.jeonse ? <>전세 <strong className="text-emerald-600">{manwonText(price.jeonse.amount)}</strong> ({areaText(price.jeonse.areaSqm)}, {dotDate(price.jeonse.dealDate)})</>
                          : null}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </main>
    </div>
  );
}
