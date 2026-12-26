import type { Apartment } from "@/lib/apartments";
import { isRentalOnlyApt } from "@/lib/representativePrice";

export interface AptMarker {
  id: string;
  name: string;
  lat: number;
  lng: number;
  pyeong: number;
  areaSqm?: number;      // 전용면적 (㎡) - 소수점 1자리 정규화
  priceNum: number;      // 만원 단위 (매매)
  rentNum?: number;       // 만원 단위 (전세)
  avgPrice: string;      // 표시용 (예: "30.5억")
  region: string;
  rawRegion?: string;    // 원본 시·군·구 (법정동 코드 매핑용)
  district?: string;     // 읍면동
  jibun?: string;        // 지번 (예: "6235", "1008")
  addressName?: string;  // 전체 지번 주소 (예: "경기 남양주시 다산동 6235")
  isRealPrice?: boolean; // 국토부 실거래 검증 여부
  isRentalOnly?: boolean; // 임대전용 단지 여부 (청년주택, 공공임대 등) - 매매가 불가
  rentalType?: string;   // 임대 유형 (youth_public, public 등)
  builtYear?: number;
  householdCount?: number;
  schoolScore?: number;
  trafficScore?: number;

  far?: number;          // 용적률 (%)
  bcr?: number;          // 건폐율 (%)
  jeonseRatio?: number;  // 전세가율 (%)
  gapPrice?: number;     // 갭가격 (만원)
  rentalBizRatio?: number;// 임대사업율 (%)
  monthlyYield?: number; // 월세수익률 (%)
  parkingRatio?: number; // 세대당 주차대수
  parking_total?: number; // 총 주차대수
  dong_count?: number;    // 총 동수
  hallType?: string;     // 현관구조
  heatingType?: string;  // 난방방식
}

/**
 * 한국 아파트 평형(공급) -> 국토부 표준 전용면적(㎡) 정밀 환산
 * 24~25평형 -> 59㎡, 30평형 -> 74㎡, 33~34평형 -> 84.8~84.9㎡
 */
export function getStandardExclusiveAreaSqm(pyeong: number, existingSqm?: number): number {
  if (existingSqm && existingSqm > 10 && existingSqm < 300) {
    const isGrossAreaMistake = Math.abs(existingSqm - pyeong * 3.3) < 0.5;
    if (!isGrossAreaMistake) {
      return Math.round(existingSqm * 10) / 10;
    }
  }

  const p = Math.round(pyeong);
  if (p <= 18) return Math.round(p * 2.3 * 10) / 10;
  if (p <= 22) return 49.0;
  if (p <= 26) return 59.0;
  if (p <= 31) return 74.0;
  if (p <= 35) return 84.8;
  if (p <= 40) return 101.5;
  if (p <= 45) return 114.5;
  if (p <= 52) return 130.0;
  return Math.round(p * 2.5 * 10) / 10;
}

/** 지도 핀 하나. 가격은 비워 두고, 단지 ID별로 확인된 실거래를 받아야만 채운다. */
export function toMarker(apt: Apartment): AptMarker {
  const isRentalOnly = isRentalOnlyApt(apt);
  return {
    id: apt.id,
    name: apt.name,
    lat: Number(apt.lat) || 0,
    lng: Number(apt.lng) || 0,
    pyeong: apt.area_pyeong ?? 33,
    areaSqm: apt.area_sqm ? Math.round(apt.area_sqm * 10) / 10 : getStandardExclusiveAreaSqm(apt.area_pyeong ?? 33),
    priceNum: 0,
    rentNum: 0,
    avgPrice: isRentalOnly ? "임대전용" : "가격없음",
    region: `${apt.region} ${apt.district}`,
    rawRegion: apt.region,
    district: apt.district,
    jibun: apt.jibun,
    addressName: apt.jibun ? `${apt.region} ${apt.district} ${apt.jibun}` : undefined,
    isRealPrice: false,
    isRentalOnly,
    rentalType: apt.rentalType,
    builtYear: apt.built_year ?? undefined,
    householdCount: apt.household_count,
    schoolScore: apt.school_score,
    trafficScore: apt.traffic_score,
    far: apt.far,
    bcr: apt.bcr,
    jeonseRatio: apt.jeonseRatio,
    gapPrice: 0,
    rentalBizRatio: apt.rentalBizRatio,
    monthlyYield: apt.monthlyYield,
    parkingRatio: apt.parkingRatio || (apt.parking_total && apt.household_count ? Number((apt.parking_total / apt.household_count).toFixed(2)) : undefined),
    parking_total: apt.parking_total,
    dong_count: apt.dong_count,
    hallType: apt.hallType,
    heatingType: apt.heatingType,
  };
}

/** 비아파트(오피스텔 단독/상가아파트)와 테스트용 이름은 지도에 올리지 않는다. */
export const isMappableName = (name: string) =>
  !/오피스텔|상가아파트|테스|테슽|더미|sample/.test(name) || /더미캘란|더미켈란/.test(name);
