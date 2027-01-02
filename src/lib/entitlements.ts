// 요금제가 약속하는 기능의 단일 출처.
// - 요금제 화면의 혜택 목록, 기능 잠금(hasFeature), 서버 권한 응답이 모두 이 표를 따른다.
// - status가 "live"인 기능만 유료 혜택으로 판다. "planned"는 요금제 화면에 '준비 중'으로만 보이고
//   결제 금액의 근거로 쓰지 않는다. 기능을 출시하면 status만 "live"로 바꾼다.

export type PaidPlan = "premium" | "realtor" | "business";
export type PlanId = "general" | PaidPlan;
export type FeatureStatus = "live" | "planned";

export type FeatureKey =
  | "basic_prices" | "compare_2" | "subscription_calendar" | "renewal_basic" | "nearby_search" | "community"
  | "full_history" | "pro_reports" | "renewal_ranking" | "compare_3" | "map_layers" | "price_alerts"
  | "report_download" | "field_briefing"
  | "partner_profile" | "partner_priority" | "partner_listings" | "partner_chat" | "partner_weekly_report"
  | "partner_dashboard" | "partner_customer_db" | "partner_register"
  | "local_exposure" | "local_coupons" | "local_stats" | "local_map_pin" | "local_shop_badge" | "local_banner" | "local_qna";

export type Feature = { key: FeatureKey; label: string; plans: PlanId[]; status: FeatureStatus; highlight?: boolean; note?: string };

const ALL: PlanId[] = ["general", "premium", "realtor", "business"];
const PRO: PlanId[] = ["premium", "realtor"];

export const FEATURES: Feature[] = [
  { key: "basic_prices", label: "전국 아파트 실거래가 및 시세 기본 조회", plans: ALL, status: "live" },
  { key: "compare_2", label: "단지 비교 최대 2곳", plans: ALL, status: "live" },
  { key: "subscription_calendar", label: "한국부동산원 청약 캘린더 및 일정 열람", plans: ALL, status: "live" },
  { key: "renewal_basic", label: "재개발·정비사업 구역 현황·지도 기본 레이어 및 1순위 추천", plans: ALL, status: "live" },
  { key: "nearby_search", label: "지역 명소 및 주변 시설 정보 검색", plans: ALL, status: "live" },
  { key: "community", label: "입주민 커뮤니티 글 열람 및 댓글 작성", plans: ALL, status: "live" },

  { key: "full_history", label: "저장된 기간의 전체 거래 이력 및 신고가 분석", plans: PRO, status: "live", highlight: true },
  { key: "pro_reports", label: "단지별 심층 분석 리포트 및 분담금 시뮬레이션", plans: PRO, status: "live", highlight: true },
  { key: "renewal_ranking", label: "맞춤 정비구역 2~5순위 추천", plans: PRO, status: "live", highlight: true },
  { key: "compare_3", label: "단지 비교 최대 3곳", plans: PRO, status: "live", highlight: true },
  { key: "map_layers", label: "지형·경사도 지도 레이어", plans: PRO, status: "live", highlight: true },
  { key: "price_alerts", label: "관심 단지 가격 변동 알림 (사이트 방문 시 확인)", plans: PRO, status: "live" },
  { key: "report_download", label: "심층 리포트 PDF 저장·인쇄", plans: PRO, status: "live" },
  { key: "field_briefing", label: "추천 임장 루트 및 정비구역 분석 브리핑", plans: PRO, status: "live" },

  { key: "partner_profile", label: "활동 지역 '인증 중개사' 프로필 및 뱃지 (자격 확인 후)", plans: ["realtor"], status: "live", highlight: true },
  { key: "partner_priority", label: "아파트·재개발 상세페이지 중개사무소 노출", plans: ["realtor"], status: "live", highlight: true },
  { key: "partner_listings", label: "매물 등록 무제한 · 운영자 검수 통과 표시", plans: ["realtor"], status: "live", highlight: true },
  { key: "partner_dashboard", label: "매물 관리 및 조회·클릭·문의 통계 대시보드", plans: ["realtor"], status: "live" },
  { key: "partner_chat", label: "잠재 매수자와 1:1 안심 채팅 상담", plans: ["realtor"], status: "live" },
  { key: "partner_weekly_report", label: "지역 실거래 주간 동향 리포트", plans: ["realtor"], status: "live" },
  { key: "partner_register", label: "확인설명서용 대장 정보 복사 · 매물 면적·층 자동 입력", plans: ["realtor"], status: "live" },
  { key: "partner_customer_db", label: "고객 DB 관리", plans: ["realtor"], status: "live" },

  { key: "local_exposure", label: "아파트 상세 '우리동네 학원·맛집'·로컬 파트너 지도 우선 노출", plans: ["business"], status: "live", highlight: true },
  { key: "local_coupons", label: "입주민 대상 할인 쿠폰 & 체험 이벤트 발행 (검수 후 게시)", plans: ["business"], status: "live", highlight: true },
  { key: "local_stats", label: "쿠폰·이벤트 관리 및 월간 조회·클릭·문의 통계 대시보드", plans: ["business"], status: "live" },
  { key: "local_map_pin", label: "지도 브랜드 핀 (약력·커리큘럼·메뉴판)", plans: ["business"], status: "live" },
  { key: "local_shop_badge", label: "커뮤니티 '동네 인증 상점' 뱃지 (사업자 확인 후)", plans: ["business"], status: "live" },
  { key: "local_banner", label: "신규 입주 단지 타겟 오픈 이벤트 배너", plans: ["business"], status: "live" },
  { key: "local_qna", label: "지역 주민 Q&A 소통 채널", plans: ["business"], status: "live" },
];

const BY_KEY = new Map(FEATURES.map((feature) => [feature.key, feature]));

/** 연간 결제 할인율. 연간 금액은 월 요금 × 12에서 이만큼 뺀 값이다. */
const YEARLY_DISCOUNT = 0.2;
const yearlyOf = (monthly: number) => Math.round(monthly * (1 - YEARLY_DISCOUNT)) * 12;

export const PLAN_PRICES: Record<PaidPlan, { monthly: number; yearly: number; label: string }> = {
  premium: { monthly: 9900, yearly: yearlyOf(9900), label: "유료 회원 (PRO)" },
  realtor: { monthly: 29000, yearly: yearlyOf(29000), label: "공인중개사 회원" },
  business: { monthly: 14900, yearly: yearlyOf(14900), label: "학원 및 식당 회원" },
};

/** 연간 결제가 월간 12개월보다 싼 비율(%). */
export function yearlyDiscountPct(monthly: number, yearly: number): number {
  return monthly > 0 ? Math.round((1 - yearly / (monthly * 12)) * 100) : 0;
}

/** "월 ₩9,900 · 연간 ₩7,920/월" */
export function planPriceText(plan: PaidPlan): string {
  const { monthly, yearly } = PLAN_PRICES[plan];
  return `월 ₩${monthly.toLocaleString("ko-KR")} · 연간 ₩${(yearly / 12).toLocaleString("ko-KR")}/월`;
}

/** 요금제가 실제로 열어 주는 기능 (출시된 것만). */
export function planFeatures(plan: PlanId): FeatureKey[] {
  return FEATURES.filter((feature) => feature.status === "live" && feature.plans.includes(plan)).map((feature) => feature.key);
}

export function planIncludes(plan: PlanId, key: FeatureKey): boolean {
  const feature = BY_KEY.get(key);
  return Boolean(feature && feature.status === "live" && feature.plans.includes(plan));
}

export function featureLabel(key: FeatureKey): string {
  return BY_KEY.get(key)?.label || key;
}

/** 요금제 카드에 보일 목록: 해당 요금제 전용 기능 먼저, 상위 포함 안내는 마지막. */
export function planCardFeatures(plan: PlanId): Feature[] {
  // 상위 요금제에 이미 있는 기능(무료 기본, 중개사 회원의 PRO 포함분)은 카드 끝의 '포함' 한 줄로 대신한다.
  const inherited = (feature: Feature) => (plan !== "general" && feature.plans.includes("general")) || (plan === "realtor" && feature.plans.includes("premium"));
  const own = FEATURES.filter((feature) => feature.plans.includes(plan) && !inherited(feature));
  // 아직 출시하지 않은 기능은 요금제 카드에 보이지 않는다 (status를 "live"로 바꾸면 자동으로 나타난다)
  return own.filter((f) => f.status === "live");
}
