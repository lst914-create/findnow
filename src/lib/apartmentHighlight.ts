import type { Apartment } from "@/lib/apartments";

// 단지별 가장 밀접한 핵심 특징 1가지 추출 헬퍼 (카드 양식 통일용)
export interface AptHighlightFeature {
  icon: string;
  label: string;
  badge?: string;
  theme: "blue" | "emerald" | "indigo" | "purple" | "rose" | "amber";
}

export function getApartmentHighlightFeature(apt: Apartment): AptHighlightFeature | null {
  // 1. 영구 한강조망 또는 한강 초밀접 (도보 5분 이내)
  if (apt.is_hangang_view) {
    return {
      icon: "🌊",
      label: "영구 한강조망 프리미엄",
      badge: "영구 한강조망",
      theme: "blue",
    };
  }
  if (apt.hangang_minutes && apt.hangang_minutes <= 5) {
    return {
      icon: "🌊",
      label: `한강변 도보 ${apt.hangang_minutes}분`,
      badge: "한강 수변생활권",
      theme: "blue",
    };
  }

  // 2. 하이엔드 랜드마크 단지
  if (apt.tags?.some((t) => /고가랜드마크|하이엔드/.test(t))) {
    const gu = apt.region.split(" ")[1] || apt.district;
    return {
      icon: "💎",
      label: `${gu} 최상위 하이엔드 랜드마크`,
      badge: "하이엔드 랜드마크",
      theme: "purple",
    };
  }

  // 3. 초역세권 (도보 3분 이내로 전철역과 직접 인접한 단지만)
  if (apt.walk_minutes && apt.walk_minutes <= 3 && apt.station) {
    return {
      icon: "🚇",
      label: `${apt.station} 도보 ${apt.walk_minutes}분`,
      badge: `초역세권 (${apt.walk_minutes}분)`,
      theme: "indigo",
    };
  }

  // 4. 초등학교를 품은 아파트 (태그에 '초품아'가 공인된 단지만)
  if (apt.tags?.includes("초품아")) {
    const schoolName = apt.school_name || apt.schools?.[0] || "초등학교";
    return {
      icon: "🏫",
      label: `${schoolName} 품은 단지`,
      badge: "초품아",
      theme: "emerald",
    };
  }

  // 5. 1,500세대 이상 메가 대단지 (압도적 규모)
  if ((apt.household_count ?? 0) >= 1500) {
    return {
      icon: "🏗️",
      label: `${(apt.household_count ?? 0).toLocaleString()}세대 메가 대단지`,
      badge: `${(apt.household_count ?? 0).toLocaleString()}세대 대단지`,
      theme: "purple",
    };
  }

  // 6. 입주 2년 이내의 진짜 신축
  const age = apt.built_year ? new Date().getFullYear() - apt.built_year : 99;
  if (age <= 2 && age >= 0) {
    return {
      icon: "✨",
      label: `${apt.built_year}년 준공 신축 단지`,
      badge: age === 0 ? "올해 신축 입주" : `${age}년차 신축`,
      theme: "amber",
    };
  }

  // 그 외 일반 단지는 억지 특징을 부여하지 않고 미표시 (깔끔한 UI 유지)
  return null;
}
