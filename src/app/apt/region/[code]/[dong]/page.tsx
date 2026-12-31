import { byReportedPrice, priceOrderLabel } from "@/lib/regionPriceOrder";
import SearchTrail from "@/components/SearchTrail";
import {dongPath} from "@/lib/dongUrl";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import RegionHeader from "@/app/apt/RegionHeader";
import { findRegion, getRegionPrices, lastDealDate } from "@/lib/aptIndex";

import { areaText, dotDate, manwonText } from "@/lib/aptSummaryTypes";
import { pageMetadata } from "@/lib/seo";
import { MIN_DONG_APTS, NOINDEX } from "@/lib/indexability";

interface PageProps {
  params: Promise<{ code: string; dong:string }>;
}

// 첫 방문 때 만들고 하루 동안 CDN에 둔다 (단지 상세와 같은 방식)
export const revalidate = 86400;
export async function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const {code,dong:slug}=await params;
  const dong=decodeURIComponent(slug);
  const region=findRegion(code);
  if(!dongPath(code,dong)||!region?.apts.some(a=>a.district===dong)) notFound();
  if (!region) return { title: "지역을 찾을 수 없습니다", robots: { index: false } };
  const place = region.name === region.sido ? region.sido : `${region.sido} ${region.name}`;
  const prices = await getRegionPrices(region.codes);
  const traded = region.apts.filter(a => a.district === dong && lastDealDate(prices[a.id])).length;
  return { ...pageMetadata(
    dongPath(code,dong),
    `${place} ${dong} 아파트 매매·전세 실거래가`,
    `${place} ${dong} 아파트 단지를 모았습니다. 단지마다 최근 매매·전세 실거래가와 세대수, 준공연도를 확인하세요.`,
  ), ...(traded >= MIN_DONG_APTS ? {} : NOINDEX) };
}

export default async function RegionApartmentsPage({ params }: PageProps) {
  const {code,dong:slug}=await params;
  const dong=decodeURIComponent(slug);
  const region=findRegion(code);
  if(!dongPath(code,dong)||!region?.apts.some(a=>a.district===dong)) notFound();
  if (!region) notFound();
  const place = region.name === region.sido ? region.sido : `${region.sido} ${region.name}`;

  const prices=await getRegionPrices(region.codes);
  const apts=region.apts.filter(a=>a.district===dong&&lastDealDate(prices[a.id]));
  if(!apts.length) notFound();
  const parent="/apt/region/"+code;
  return (<div className="min-h-screen bg-slate-50 pb-24">
    <SearchTrail items={[["홈","/"],["지역별 아파트","/apt"],[place,parent],[dong,dongPath(code,dong)]]}/>
    <RegionHeader trail={[{href:"/apt",label:"지역별 아파트"},{href:parent,label:place},{label:dong}]} />
    <main className="mx-auto max-w-5xl px-4 py-8">
      <h1 className="text-2xl font-black">{place} {dong} 아파트 실거래가</h1>
        <p className="mt-2 text-xs font-semibold text-indigo-700">{priceOrderLabel}</p>
      <section className="mt-5 rounded-2xl bg-white p-5">
        <h2 className="font-bold">최근 5년 거래 단지 {apts.length}곳</h2>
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
                          : null} {price?.jeonse ? <>전세 <strong className="text-emerald-600">{manwonText(price.jeonse.amount)}</strong> ({areaText(price.jeonse.areaSqm)}, {dotDate(price.jeonse.dealDate)})</>
                          : null}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        <Link href={parent} className="block mt-5 text-blue-700">{place} 다른 동 보기 →</Link>
      </main>
    </div>
  );
}
