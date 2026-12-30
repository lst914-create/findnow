"use client";

import Link from "next/link";
import type { Apartment } from "@/lib/apartments";
import { getApartmentHighlightFeature } from "@/lib/apartmentHighlight";
import { aptPriceImage } from "@/lib/aptPriceImage";
import { formatPriceToUk, isRentalOnlyApt } from "@/lib/representativePrice";
import AptCardActionButtons from "@/components/AptCardActionButtons";
import type { R2MarkerPrices, R2MarkerTrade } from "@/hooks/useR2MarkerPrices";
import { preloadApartmentTransactions } from "@/lib/apartmentTransactionsClient";

interface ApartmentListingCardProps {
  apt: Apartment;
  price?: R2MarkerPrices | null;
  loadingPrices: boolean;
  priceError: boolean;
}

/** 최신 실거래를 받기 전(검색엔진이 읽는 초기 HTML 포함)에 보여 줄 문구 */
const PENDING_LABEL = "단지에서 보기";

function amountLabel(trade: R2MarkerTrade | null | undefined, priceResolved: boolean, loading: boolean, error: boolean, fallback?: string) {
  if (trade?.amount) return formatPriceToUk(trade.amount);
  if (priceResolved) return "실거래가 없음";
  if (error && !loading) return fallback || "불러오지 못함";
  // 받아오는 동안에는 단지 자료에 있는 대표 실거래가(있으면)나 안내 문구를 둔다
  return fallback || PENDING_LABEL;
}

/** 실제 거래 면적이 있으면 그것을 쓴다 (단지 자료의 대표 면적은 84㎡ 기본값인 경우가 많다) */
function tradeAreaLabel(trade: R2MarkerTrade | null | undefined) {
  const sqm = Number(trade?.areaSqm || 0);
  if (!(sqm > 0)) return null;
  return `${Number((Math.round(sqm * 10) / 10).toFixed(1))}㎡ (${trade?.pyeong || Math.round(sqm * 0.3025 / 0.76)}평형)`;
}

/** 1년보다 오래된 거래는 최신 시세처럼 보이지 않게 거래 월을 붙인다 */
function staleNote(trade: R2MarkerTrade | null | undefined) {
  const date = String(trade?.dealDate || "");
  if (!/^\d{4}-\d{2}/.test(date)) return "";
  const dealt = new Date(`${date.slice(0, 7)}-01T00:00:00+09:00`);
  const oneYearAgo = new Date();
  oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);
  return dealt < oneYearAgo ? `${date.slice(2, 4)}.${date.slice(5, 7)} 거래` : "";
}

function areaLabel(apt: Apartment) {
  const sqm = Number(apt.area_sqm || 0);
  const pyeong = Number(apt.area_pyeong || 34);
  if (sqm > 0 && sqm < 300 && !(pyeong <= 35 && sqm >= 100)) {
    return `${Number((Math.round(sqm * 10) / 10).toFixed(1))}㎡`;
  }
  if (pyeong <= 26) return "59㎡";
  if (pyeong <= 31) return "74㎡";
  if (pyeong <= 35) return "84.8㎡";
  return `${Math.round(pyeong * 2.5 * 10) / 10}㎡`;
}

function monthlyRentLabel(trade: R2MarkerTrade | null | undefined, priceResolved: boolean, loading: boolean, error: boolean) {
  if (trade?.amount && trade.monthlyRent > 0) {
    return `보증금 ${formatPriceToUk(trade.amount)} / 월 ${trade.monthlyRent.toLocaleString()}만`;
  }
  if (priceResolved) return "실거래가 없음";
  if (error && !loading) return "불러오지 못함";
  return PENDING_LABEL;
}

export default function ApartmentListingCard({ apt, price, loadingPrices, priceError }: ApartmentListingCardProps) {
  const feature = getApartmentHighlightFeature(apt);
  const isRentalOnly = isRentalOnlyApt(apt);
  const year = apt.built_year || undefined;
  const currentYear = new Date().getFullYear();
  const parkingRatio = apt.parkingRatio || (apt.parking_total && apt.household_count
    ? Number((apt.parking_total / apt.household_count).toFixed(2))
    : undefined);
  const priceResolved = price !== undefined;
  // 단지 자료의 대표 실거래가 (최신 실거래 기준) — 실시간 값을 받기 전 초기 화면에 쓴다
  const staticSale = (apt.is_real_price || apt.isRealPrice) && Number(apt.avgPrice) > 0 ? formatPriceToUk(Number(apt.avgPrice)) : undefined;
  // 가격을 받기 전에는 그림을 비워 두어, 받은 뒤 다른 가격대 그림으로 바뀌며 깜빡이지 않게 한다
  const knownPrice = price?.sale?.amount || (staticSale ? Number(apt.avgPrice) : 0);
  const image = knownPrice || priceResolved || !loadingPrices ? aptPriceImage(knownPrice) : null;
  const saleLabel = isRentalOnly ? "임대전용" : amountLabel(price?.sale, priceResolved, loadingPrices, priceError, staticSale);
  const jeonseLabel = amountLabel(price?.jeonse, priceResolved, loadingPrices, priceError);
  // 전세가율은 같은 평형·비슷한 시기(1년 안) 거래끼리만 비교한다. 평형이 다르면 전세가 매매보다 높아 보일 수 있다.
  const sameSize = price?.sale && price?.jeonse && Math.abs(Number(price.sale.areaSqm) - Number(price.jeonse.areaSqm)) <= 3;
  const closeInTime = price?.sale && price?.jeonse
    && Math.abs(new Date(price.sale.dealDate).getTime() - new Date(price.jeonse.dealDate).getTime()) <= 365 * 86400000;
  const jeonseRatio = price?.sale?.amount && price?.jeonse?.amount && !price.sale.rightsOnly && sameSize && closeInTime
    ? Math.round((price.jeonse.amount / price.sale.amount) * 100)
    : null;
  const saleNote = [price?.sale?.rightsOnly ? "입주권·분양권" : "", staleNote(price?.sale)].filter(Boolean).join(" · ");
  const jeonseNote = staleNote(price?.jeonse);
  const tradeArea = tradeAreaLabel(price?.sale) || tradeAreaLabel(price?.jeonse);

  return (
    <Link
      href={`/apt/${apt.id}`}
      onPointerEnter={() => preloadApartmentTransactions(apt.id, { name: apt.name, region: apt.region, district: apt.district })}
      onFocus={() => preloadApartmentTransactions(apt.id, { name: apt.name, region: apt.region, district: apt.district })}
      onTouchStart={() => preloadApartmentTransactions(apt.id, { name: apt.name, region: apt.region, district: apt.district })}
      className="group relative bg-white rounded-2xl border border-slate-200/80 overflow-hidden shadow-sm hover:shadow-xl hover:shadow-indigo-500/10 hover:-translate-y-1 transition-all duration-300 flex flex-col"
    >
      <div className="relative h-[150px] overflow-hidden bg-slate-300">
        {image && (
          <img
            src={image}
            alt=""
            className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
            loading="lazy"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-900/75 via-slate-800/30 to-transparent" />
        <AptCardActionButtons apt={apt} className="absolute top-3 left-3" />
        <div className="absolute inset-x-3 bottom-3 text-white">
          <div className="mb-1 flex flex-wrap gap-1">
            {apt.tags?.filter((tag) => tag.trim() !== "공동주택" && !/실거래가?연동|실거래인증/.test(tag)).slice(0, 3).map((tag) => (
              <span key={tag} className="rounded-full border border-white/40 bg-white/25 px-2 py-0.5 text-[10px] font-bold backdrop-blur-sm">#{tag}</span>
            ))}
          </div>
          <div className="text-[11px] font-semibold text-white/80 drop-shadow">{apt.region} {apt.district}</div>
          <h3 className="truncate text-base font-extrabold leading-tight drop-shadow-md">{apt.name}</h3>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 text-[11px] font-semibold text-white/80">
            {apt.household_count ? <span>🏢 {apt.household_count.toLocaleString()}세대</span> : null}
            {year ? <span>📅 {year}년 ({currentYear - year}년차)</span> : null}
            {Boolean(price?.sale?.pyeong || price?.jeonse?.pyeong || apt.area_pyeong) && <span>📐 {price?.sale?.pyeong || price?.jeonse?.pyeong || apt.area_pyeong}평</span>}
          </div>
        </div>
        {feature && (
          <span className="absolute right-3 top-3 rounded-full border border-white/20 bg-black/40 px-2.5 py-1 text-[10px] font-bold text-white backdrop-blur-sm">
            {feature.icon} {feature.badge || feature.label}
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-3 p-4 sm:p-5">
        <div className="space-y-2 rounded-xl border border-slate-100 bg-slate-50/80 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-rose-600">● 매매 실거래</span>
            <span className="text-right text-sm font-extrabold text-rose-600">
              {saleNote && <span className="mr-1.5 rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold text-rose-500">{saleNote}</span>}
              {saleLabel}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 border-t border-slate-200/70 pt-2">
            <span className="text-xs font-bold text-blue-600">● 전세 실거래</span>
            <span className="flex items-center gap-1.5 text-right text-xs font-bold text-blue-700">
              {jeonseNote && <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-blue-500">{jeonseNote}</span>}
              {jeonseLabel}
              {jeonseRatio !== null && <span className="rounded border border-blue-100 bg-blue-50 px-1.5 py-0.5 text-[10px]">{jeonseRatio}%</span>}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 border-t border-slate-200/70 pt-2">
            <span className="text-xs font-bold text-emerald-700">● 월세 실거래</span>
            <span className="text-right text-xs font-semibold text-emerald-800">{monthlyRentLabel(price?.wolse, priceResolved, loadingPrices, priceError)}</span>
          </div>
          <div className="space-y-1 border-t border-slate-200/70 pt-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-400">전용면적</span>
              <span className="font-semibold text-slate-800">{tradeArea || `${areaLabel(apt)}${apt.area_pyeong ? ` (${apt.area_pyeong}평형)` : ""}`}</span>
            </div>
            {Boolean(parkingRatio || apt.parking_total || apt.dong_count) && <div className="flex items-center justify-between gap-2">
              <span className="text-slate-400">{parkingRatio || apt.parking_total ? "주차 / 규모" : "규모"}</span>
              <span className="text-right font-semibold text-slate-800">
                {parkingRatio ? `세대당 ${parkingRatio}대` : apt.parking_total ? `총 ${apt.parking_total.toLocaleString()}대` : ""}
                {apt.parking_total && parkingRatio ? ` (총 ${apt.parking_total.toLocaleString()}대)` : ""}
                {apt.dong_count ? `${parkingRatio || apt.parking_total ? " · " : ""}${apt.dong_count}개동` : ""}
              </span>
            </div>}
          </div>
        </div>

        <div className="grid flex-1 grid-cols-2 gap-2 text-xs">
          <div className="flex flex-col justify-between rounded-xl border border-blue-100/70 bg-blue-50/70 p-2.5">
            <span className="text-[10px] text-slate-400">🎓 가까운 초등학교</span>
            <span className="mt-1 truncate font-bold text-blue-900">{apt.school_name || apt.schools?.[0] || "1.5km 안에 초등학교 없음"}</span>
            <span className="mt-0.5 text-[11px] text-blue-700">{apt.school_dist || ""}</span>
          </div>
          <div className="flex flex-col justify-between rounded-xl border border-indigo-100/70 bg-indigo-50/70 p-2.5">
            <span className="text-[10px] text-slate-400">{apt.searchOrigin ? "📍 검색 기준점" : "🚇 가까운 지하철역"}</span>
            <span className="mt-1 truncate font-bold text-indigo-900">{apt.searchOrigin?.name || apt.station || "1.5km 안에 역 없음"}</span>
            <span className="mt-0.5 text-[11px] text-indigo-700">{apt.searchOrigin ? `직선 ${apt.searchOrigin.meters.toLocaleString("ko-KR")}m` : apt.walk_minutes ? `도보 약 ${apt.walk_minutes}분` : ""}</span>
          </div>
        </div>
      </div>
    </Link>
  );
}
