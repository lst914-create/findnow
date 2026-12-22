// 부동산 거래 부대비용 계산 (금액 단위: 원).
// 중개보수: 공인중개사법 시행규칙 [별표 1] 주택 상한요율 (2021.10.19 개정).
// 취득세: 지방세법 제11조 주택 유상취득 1주택(무주택·일시적 2주택 포함) 세율 + 지방교육세 + 농어촌특별세.

export type DealType = "매매" | "전세" | "월세";

type Band = { upTo: number; rate: number; cap?: number };

const SALE_BANDS: Band[] = [
  { upTo: 50_000_000, rate: 0.006, cap: 250_000 },
  { upTo: 200_000_000, rate: 0.005, cap: 800_000 },
  { upTo: 900_000_000, rate: 0.004 },
  { upTo: 1_200_000_000, rate: 0.005 },
  { upTo: 1_500_000_000, rate: 0.006 },
  { upTo: Infinity, rate: 0.007 },
];

const LEASE_BANDS: Band[] = [
  { upTo: 50_000_000, rate: 0.005, cap: 200_000 },
  { upTo: 100_000_000, rate: 0.004, cap: 300_000 },
  { upTo: 600_000_000, rate: 0.003 },
  { upTo: 1_200_000_000, rate: 0.004 },
  { upTo: 1_500_000_000, rate: 0.005 },
  { upTo: Infinity, rate: 0.006 },
];

/** 중개보수 계산 기준 거래금액. 월세는 보증금 + 월세×100, 그 값이 5천만원 미만이면 보증금 + 월세×70. */
export function brokerageBase(type: DealType, amount: number, monthlyRent = 0): number {
  if (type !== "월세") return amount;
  const base = amount + monthlyRent * 100;
  return base < 50_000_000 ? amount + monthlyRent * 70 : base;
}

/** 거래금액 구간의 법정 상한요율과 한도액. */
export function brokerageLimit(type: DealType, base: number): Band {
  const bands = type === "매매" ? SALE_BANDS : LEASE_BANDS;
  return bands.find((b) => base < b.upTo) ?? bands[bands.length - 1];
}

/** 적용 요율로 계산한 중개보수 (구간 한도액이 있으면 그 이하). */
export function brokerageFee(base: number, rate: number, cap?: number): number {
  const fee = Math.floor(base * rate);
  return cap ? Math.min(fee, cap) : fee;
}

export type AcquisitionTax = { rate: number; acquisition: number; education: number; ruralSpecial: number; total: number };

/** 1주택 기준 주택 매매 취득세. exclusiveAreaSqm은 전용면적(85㎡ 초과면 농어촌특별세 0.2%). */
export function acquisitionTax(price: number, exclusiveAreaSqm: number): AcquisitionTax {
  let rate: number;
  if (price <= 600_000_000) rate = 0.01;
  // 6억~9억: (취득가액 × 2/3억 − 3)%, 소수점 다섯째자리에서 반올림
  else if (price <= 900_000_000) rate = Math.round(((price / 100_000_000) * (2 / 3) - 3) * 10_000) / 10_000 / 100;
  else rate = 0.03;
  const acquisition = Math.floor(price * rate);
  const education = Math.floor(acquisition * 0.1); // 지방교육세: 취득세의 10%
  const ruralSpecial = exclusiveAreaSqm > 85 ? Math.floor(price * 0.002) : 0;
  return { rate, acquisition, education, ruralSpecial, total: acquisition + education + ruralSpecial };
}

export type RegistrationCost = { scrivener: number; stamp: number; registryFee: number; bondDiscount: number; total: number };

/**
 * 소유권이전 등기 비용 추정 (법무사 위임 기준).
 * - 법무사 보수: 거래금액 구간별 통상 수준 (부가세 포함 추정)
 * - 인지세: 인지세법 기재 금액
 * - 등기신청수수료: 15,000원
 * - 국민주택채권 즉시매도 손실: 시가표준액(매매가의 70% 가정) × 매입비율 2.6% × 할인율 5% 가정
 */
export function registrationCost(price: number): RegistrationCost {
  const scrivener =
    price <= 100_000_000 ? 350_000 :
    price <= 300_000_000 ? 450_000 :
    price <= 500_000_000 ? 550_000 :
    price <= 1_000_000_000 ? 700_000 : 900_000;
  const stamp =
    price <= 10_000_000 ? 0 :
    price <= 30_000_000 ? 20_000 :
    price <= 50_000_000 ? 40_000 :
    price <= 100_000_000 ? 70_000 :
    price <= 1_000_000_000 ? 150_000 : 350_000;
  const registryFee = 15_000;
  const bondDiscount = Math.round(price * 0.7 * 0.026 * 0.05);
  return { scrivener, stamp, registryFee, bondDiscount, total: scrivener + stamp + registryFee + bondDiscount };
}

/** 원 → "9억 8,846만원" (만원 미만 버림). */
export function formatWon(won: number): string {
  const man = Math.floor(Math.max(0, won) / 10_000);
  const uk = Math.floor(man / 10_000);
  const rest = man % 10_000;
  if (uk && rest) return `${uk}억 ${rest.toLocaleString()}만원`;
  if (uk) return `${uk}억원`;
  if (man) return `${man.toLocaleString()}만원`;
  return `${Math.max(0, Math.round(won)).toLocaleString()}원`;
}
