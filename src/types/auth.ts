import { planCardFeatures, PLAN_PRICES } from "@/lib/entitlements";

export type UserRole = "general" | "premium" | "realtor" | "business";

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  provider: "email" | "kakao" | "naver" | "google";
  avatar?: string;
  phone?: string;
  createdAt: string;

  // 유료 회원 정보
  subscription?: {
    plan: "monthly" | "yearly";
    expiresAt: string;
    autoRenew: boolean;
  };

  // 공인중개사 회원 전용 정보
  realtorInfo?: {
    agencyName: string;
    licenseNumber: string;
    contact: string;
    targetRegion: string;
    isVerified: boolean;
  };

  // 학원 및 식당/상가 회원 전용 정보
  businessInfo?: {
    category: "학원/교육" | "식당/카페" | "병원/약국" | "생활/편의" | "이사/청소" | "설치/수리" | "인테리어";
    businessName: string;
    businessNumber: string;
    location: string;
    phone: string;
    isVerified: boolean;
  };
}

export interface PricingPlan {
  id: UserRole;
  name: string;
  badge?: string;
  subtitle: string;
  monthlyPrice: number;
  yearlyPricePerMonth: number;
  yearlyTotal: number;
  ctaText: string;
  isPopular?: boolean;
  highlightColor?: string;
  targetUser: string;
  /** 요금제 혜택은 src/lib/entitlements.ts 한 곳에서 관리한다. planned = 준비 중(유료 혜택 아님). */
  features: Array<{
    text: string;
    highlight?: boolean;
    included: boolean;
    planned?: boolean;
  }>;
}

const cardFeatures = (plan: UserRole): PricingPlan["features"] => [
  ...planCardFeatures(plan).map((feature) => ({ text: feature.label, highlight: feature.highlight, included: feature.status === "live", planned: feature.status === "planned" })),
  ...(plan === "premium" ? [{ text: "무료 회원 기본 기능 전체 포함", included: true }] : []),
  ...(plan === "realtor" ? [{ text: "유료 회원(PRO) 분석 기능 전체 포함", included: true }] : []),
];

export const PRICING_PLANS: PricingPlan[] = [
  {
    id: "general",
    name: "일반 회원",
    subtitle: "전국 실거래가와 기본 부동산 정보를 자유롭게 탐색",
    monthlyPrice: 0,
    yearlyPricePerMonth: 0,
    yearlyTotal: 0,
    ctaText: "무료로 시작하기",
    targetUser: "부동산 실거래 및 청약 정보를 찾는 일반 개인",
    features: cardFeatures("general"),
  },
  {
    id: "premium",
    name: "유료 회원 (PRO)",
    badge: "심층 분석 · PRO",
    isPopular: true,
    subtitle: "성공적인 내집마련과 부동산 투자를 위한 프리미엄 AI 분석",
    monthlyPrice: PLAN_PRICES.premium.monthly,
    yearlyPricePerMonth: PLAN_PRICES.premium.yearly / 12,
    yearlyTotal: PLAN_PRICES.premium.yearly,
    ctaText: "지금 구독하기",
    highlightColor: "#e11d48",
    targetUser: "적극적인 실거주 갈아타기 & 정비사업 투자자",
    features: cardFeatures("premium"),
  },
  {
    id: "realtor",
    name: "공인중개사 회원",
    badge: "전문 파트너 🏢",
    subtitle: "단지 대표 공인중개사 인증과 검증된 매수·매도 고객 다이렉트 매칭",
    monthlyPrice: PLAN_PRICES.realtor.monthly,
    yearlyPricePerMonth: PLAN_PRICES.realtor.yearly / 12,
    yearlyTotal: PLAN_PRICES.realtor.yearly,
    ctaText: "중개사 회원 가입",
    highlightColor: "#3b82f6",
    targetUser: "단지 내 독점 영업 및 매물 홍보가 필요한 개업공인중개사",
    features: cardFeatures("realtor"),
  },
  {
    id: "business",
    name: "학원 및 식당 회원",
    badge: "로컬 파트너 🏫🍽️",
    subtitle: "아파트 입주민 대상 학원가·동네 맛집·상권 직접 브랜딩 및 홍보",
    monthlyPrice: PLAN_PRICES.business.monthly,
    yearlyPricePerMonth: PLAN_PRICES.business.yearly / 12,
    yearlyTotal: PLAN_PRICES.business.yearly,
    ctaText: "로컬 파트너 가입",
    highlightColor: "#10b981",
    targetUser: "아파트 배후 세대 고객 유치가 필수적인 원장님 & 외식업 대표님",
    features: cardFeatures("business"),
  },
];
