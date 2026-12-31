/**
 * 취득세·보유세·양도세 계산 (PRO 리포트). 기준: 2026년 적용 세법, 금액 단위는 만원.
 * 세율과 공제는 taxPolicy.ts 에 있다. 공시가격·양도차익은 사용자가 넣은 값으로만 계산하고 추천이나 판단은 하지 않는다.
 */
import { CURRENT_TAX_POLICY as P } from "./taxPolicy";

export type HouseCount = 1 | 2 | 3;
export interface TaxInput {
  price: number;          // 매매가
  officialPrice: number;  // 공시가격
  areaSqm: number;        // 전용면적
  houses: HouseCount;     // 이 집을 포함한 주택 수
  regulated: boolean;     // 조정대상지역
  years: number;          // 보유 기간 (1주택은 같은 기간 거주한 것으로 계산)
  gain: number;           // 양도차익
}
type Bracket = readonly [limit: number, rate: number];
/** 구간별 누진세 */
const progressive = (base: number, brackets: readonly Bracket[]) => {
  let tax = 0, from = 0;
  for (const [limit, rate] of brackets) {
    if (base <= from) break;
    tax += (Math.min(base, limit) - from) * rate;
    from = limit;
  }
  return tax;
};
const PROPERTY: Bracket[] = [[6000, .001], [15000, .0015], [30000, .0025], [Infinity, .004]];
const PROPERTY_SINGLE: Bracket[] = [[6000, .0005], [15000, .001], [30000, .002], [Infinity, .0035]]; // 1주택 특례: 공시가격 9억원 이하
const COMPREHENSIVE: Bracket[] = [[30000, .005], [60000, .007], [120000, .01], [250000, .013], [500000, .015], [940000, .02], [Infinity, .027]];
const COMPREHENSIVE_MULTI: Bracket[] = [[30000, .005], [60000, .007], [120000, .01], [250000, .02], [500000, .03], [940000, .04], [Infinity, .05]];
const INCOME: Bracket[] = [[1400, .06], [5000, .15], [8800, .24], [15000, .35], [30000, .38], [50000, .40], [100000, .42], [Infinity, .45]];

export function acquisitionTax({ price, areaSqm, houses, regulated }: Pick<TaxInput, "price" | "areaSqm" | "houses" | "regulated">) {
  const a = P.acquisition, large = areaSqm > 85;
  const heavy = houses === 3 ? (regulated ? a.multiAdjusted3Rate : a.multiNonAdjusted3Rate) : houses === 2 && regulated ? a.multiAdjusted2Rate : 0;
  const base = heavy || (price <= a.singleThresholdLow ? a.singleRateLow : price > a.singleThresholdHigh ? a.singleRateHigh : Math.round((price / 10000 * 2 / 3 - 3) * 100) / 10000);
  const education = heavy ? .004 : base * .1;
  const rural = !large ? 0 : heavy === .12 ? .01 : heavy ? .006 : .002;
  return { total: Math.round(price * (base + education + rural)), rate: Math.round((base + education + rural) * 10000) / 100 };
}

export function holdingTax(officialPrice: number, houses: HouseCount) {
  const single = houses === 1;
  // 1주택 공정시장가액비율: 공시가격 3억 이하 43%, 6억 이하 44%, 초과 45%
  const ratio = !single ? P.propertyTaxMarketRatioMulti : officialPrice <= 30000 ? .43 : officialPrice <= 60000 ? .44 : P.propertyTaxMarketRatioSingle;
  const base = officialPrice * ratio;
  const property = progressive(base, single && officialPrice <= 90000 ? PROPERTY_SINGLE : PROPERTY);
  const propertyTotal = property * 1.2 + base * .0014; // 지방교육세 20%, 도시지역분 0.14%
  const over = officialPrice - (single ? P.compTaxDeductions.singleOwner : P.compTaxDeductions.multiOwner);
  let comprehensive = 0;
  if (over > 0) {
    const taxable = over * P.compTaxMarketRatio;
    const gross = progressive(taxable, houses === 3 ? COMPREHENSIVE_MULTI : COMPREHENSIVE);
    // 같은 금액에 이미 매긴 재산세를 뺀다
    const overlap = property * Math.min(1, (taxable * ratio * .004) / Math.max(progressive(base, PROPERTY), 1));
    comprehensive = Math.max(0, gross - overlap) * 1.2; // 농어촌특별세 20%
  }
  return { property: Math.round(propertyTotal), comprehensive: Math.round(comprehensive), total: Math.round(propertyTotal + comprehensive) };
}

export function capitalGainsTax({ price, houses, regulated, years, gain }: Pick<TaxInput, "price" | "houses" | "regulated" | "years" | "gain">) {
  const c = P.capitalGains;
  if (gain <= 0) return { tax: 0, deduction: 0, note: "양도차익이 없어 세금이 없습니다." };
  const exempt = houses === 1 && years >= c.holdingRequirementYears;
  if (exempt && price <= c.singleExemptionLimit) return { tax: 0, deduction: 0, note: "1세대 1주택 비과세 (12억원 이하, 2년 이상 보유·거주)" };
  const taxableGain = exempt ? gain * (price - c.singleExemptionLimit) / price : gain;
  const heavy = houses > 1 && regulated && years >= 2; // 2026년 5월 10일부터 다시 시행된 다주택 중과
  const deduction = years < 3 || (houses > 1 && regulated) ? 0
    : houses === 1 ? Math.min(years * c.singleSpecialDeductionPerYear, c.singleSpecialDeductionMax)
    : Math.min(years * .02, c.multiSpecialDeductionMax);
  const base = Math.max(0, taxableGain * (1 - deduction) - c.basicDeduction);
  const tax = years < 1 ? base * .7 : years < 2 ? base * .6 : progressive(base, INCOME) + (heavy ? base * (houses === 2 ? .2 : .3) : 0);
  const note = years < 2 ? `${years < 1 ? "1년 미만 70%" : "2년 미만 60%"} 단일세율`
    : heavy ? `조정대상지역 다주택 중과 (기본세율 + ${houses === 2 ? 20 : 30}%p, 장기보유특별공제 없음)`
    : exempt ? "12억원을 넘는 부분에만 과세" : "기본세율";
  return { tax: Math.round(tax * 1.1), deduction: Math.round(deduction * 100), note }; // 지방소득세 10%
}
