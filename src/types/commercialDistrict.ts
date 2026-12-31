/**
 * 단지 주변 점포 분포 타입. 카카오 로컬의 업종별 장소 수를 쓴다 (매출·유동인구는 없음).
 */

import { DataSourceMeta } from "./dataSource";

/** 대분류 업종 코드 (소상공인 표준 분류 기반) */
export type IndustryCategoryCode =
  | "Q"   // 음식
  | "D"   // 소매
  | "R"   // 생활서비스
  | "I"   // 학문/교육
  | "J"   // 스포츠/여가
  | "F"   // 부동산
  | "G"   // 숙박
  | "H"   // 의료
  | "L"   // 관광/여행
  | "K"   // 금융/보험
  | "ETC";// 기타

/** 업종 카테고리 메타 (UI 표시용) */
export const INDUSTRY_CATEGORY_META: Record<
  IndustryCategoryCode,
  { label: string; emoji: string; color: string }
> = {
  Q:   { label: "음식",       emoji: "🍽️",  color: "#f97316" },
  D:   { label: "소매",       emoji: "🛒",  color: "#3b82f6" },
  R:   { label: "생활서비스",  emoji: "✂️",  color: "#8b5cf6" },
  I:   { label: "교육/학원",  emoji: "📚",  color: "#10b981" },
  J:   { label: "스포츠/여가", emoji: "🏋️", color: "#06b6d4" },
  F:   { label: "부동산",     emoji: "🏢",  color: "#6366f1" },
  G:   { label: "숙박",       emoji: "🛏️",  color: "#f59e0b" },
  H:   { label: "의료",       emoji: "🏥",  color: "#ef4444" },
  L:   { label: "관광/여행",  emoji: "✈️",  color: "#ec4899" },
  K:   { label: "금융/보험",  emoji: "🏦",  color: "#64748b" },
  ETC: { label: "기타",       emoji: "📦",  color: "#94a3b8" },
};

/** 업종별 집계 항목 */
export interface IndustryDistributionItem {
  code: IndustryCategoryCode;
  /** 현재 점포 수 */
  count: number;
  /** 반경 내 전체 대비 비율 (%) */
  ratio: number;
}

/** /api/commercial-district 응답 */
export interface CommercialDistrictResponse {
  lat: number;
  lng: number;
  radiusM: number;
  /** 총 점포 수 */
  totalStoreCount: number;
  /** 업종별 분포 (비율 내림차순) */
  distribution: IndustryDistributionItem[];
  meta: DataSourceMeta;
}
