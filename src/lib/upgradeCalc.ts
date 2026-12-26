import { acquisitionTax, brokerageFee, brokerageLimit, registrationCost } from "@/lib/realEstateCosts";

/**
 * 상급지 갈아타기 계산 (금액 단위: 만원).
 * 1세대 1주택자가 지금 집을 팔고 한 채로 옮기는 경우만 다룬다.
 *
 * 기준(2026년 12월):
 * - 양도세: 12억 이하 비과세, 초과분은 보유 연 4% + 거주 연 4% 공제. 2028년 1월 양도분부터 거주 중심으로 바뀐다(소득세법 2026.12.2 국회 통과).
 * - 처분 기한: 두 집 모두 조정대상지역이면 2년, 아니면 3년(소득세법 시행령, 2026.10.1).
 * - 대출: 규제지역 LTV 40%·그 밖 70%, 수도권·규제지역은 집값 15억 이하 6억 / 25억 이하 4억 / 25억 초과 2억, 은행 DSR 40%.
 */
export const RULES_AS_OF = "2026년 12월";

const REGULATED = /^(서울|경기(과천|광명|의왕|하남|구리|성남(분당|수정|중원)|안양동안|수원(영통|장안|팔달)|용인(수지|기흥)|화성동탄))/;
const plain = (region: string) => region.replace(/\s+/g, "").replace(/^서울특별시/, "서울").replace(/^경기도/, "경기").replace(/^(경기(?:성남|안양|수원|용인|화성))시/, "$1");
/** 조정대상지역·투기과열지구이자 아파트 토지거래허가구역 */
export const isRegulated = (region: string) => REGULATED.test(plain(region));
export const isMetro = (region: string) => /^(서울|경기|인천)/.test(plain(region));

const LOAN_YEARS = 30;
/** 원리금균등 월 상환액 */
export function monthlyPayment(principal: number, ratePct: number, years = LOAN_YEARS) {
  const r = ratePct / 100 / 12, n = years * 12;
  return principal <= 0 ? 0 : r === 0 ? principal / n : (principal * r) / (1 - (1 + r) ** -n);
}

export type LoanLimit = { limit: number; reason: "집값 비율" | "정부 상한" | "소득"; ltvPct: number; cap: number | null; dsrLimit: number | null };
export function loanLimit(price: number, region: string, income: number, otherYearly: number, ratePct: number): LoanLimit {
  const tight = isMetro(region) || isRegulated(region);
  const ltvPct = isRegulated(region) ? 40 : 70;
  const byLtv = (price * ltvPct) / 100;
  const cap = !tight ? null : price <= 150000 ? 60000 : price <= 250000 ? 40000 : 20000;
  let dsrLimit: number | null = null;
  if (income > 0) {
    const stressed = ratePct + (tight ? 3 : 0.75);
    const room = Math.max(0, (income * 0.4 - otherYearly) / 12);
    dsrLimit = Math.floor(room / monthlyPayment(1, stressed));
  }
  const limit = Math.floor(Math.max(0, Math.min(byLtv, cap ?? Infinity, dsrLimit ?? Infinity)));
  const reason = limit === dsrLimit ? "소득" : cap !== null && cap < byLtv ? "정부 상한" : "집값 비율";
  return { limit, reason, ltvPct, cap, dsrLimit };
}

/** 과세표준(만원) → 양도소득세 기본세율 */
function progressive(base: number) {
  const bands: [number, number, number][] = [[1400, 0.06, 0], [5000, 0.15, 126], [8800, 0.24, 576], [15000, 0.35, 1544], [30000, 0.38, 1994], [50000, 0.4, 2594], [100000, 0.42, 3594], [Infinity, 0.45, 6594]];
  const [, rate, deduct] = bands.find(([upTo]) => base <= upTo)!;
  return base * rate - deduct;
}

const brokerage = (price: number) => {
  const { rate, cap } = brokerageLimit("매매", price * 10000);
  return Math.round(brokerageFee(price * 10000, rate, cap) / 10000);
};

export type GainsTax = { tax: number; gain: number; exempt: boolean; deductionPct: number };
/** 지금 집 양도세(지방소득세 포함). regulatedWhenBought: 살 때 조정대상지역이었으면 2년 거주가 있어야 비과세다. */
export function gainsTax(sell: number, bought: number, holdYears: number, liveYears: number, regulatedWhenBought: boolean): GainsTax {
  const expense = bought > 0 ? acquisitionTax(bought * 10000, 84).total / 10000 + brokerage(bought) + brokerage(sell) : 0;
  const gain = Math.max(0, Math.round(sell - bought - expense));
  const hold = Math.floor(holdYears), live = Math.floor(Math.min(liveYears, holdYears));
  const exempt = hold >= 2 && (!regulatedWhenBought || live >= 2);
  if (gain === 0 || (exempt && sell <= 120000)) return { tax: 0, gain, exempt, deductionPct: 0 };
  if (!exempt && hold < 2) return { tax: Math.round(Math.max(0, gain - 250) * (hold < 1 ? 0.7 : 0.6) * 1.1), gain, exempt, deductionPct: 0 };
  const deductionPct = hold < 3 ? 0 : exempt && live >= 2 ? Math.min(40, hold * 4) + Math.min(40, live * 4) : Math.min(30, hold * 2);
  const taxable = exempt ? (gain * (sell - 120000)) / sell : gain;
  const base = Math.max(0, taxable * (1 - deductionPct / 100) - 250);
  return { tax: Math.round(progressive(base) * 1.1), gain, exempt, deductionPct };
}

export type HomeNow = { price: number; region: string; bought: number; holdYears: number; liveYears: number; regulatedWhenBought: boolean; loan: number; deposit: number };
export type Funds = { cash: number; income: number; otherYearly: number; ratePct: number; moving: number };

/** 지금 집을 팔고 손에 남는 돈 */
export function saleProceeds(now: HomeNow) {
  const gains = gainsTax(now.price, now.bought || now.price, now.holdYears, now.liveYears, now.regulatedWhenBought);
  const fee = brokerage(now.price);
  return { gains, fee, net: now.price - now.loan - now.deposit - gains.tax - fee };
}

export function buyingCosts(price: number, areaSqm: number) {
  const tax = Math.round(acquisitionTax(price * 10000, areaSqm).total / 10000);
  const registration = Math.round(registrationCost(price * 10000).total / 10000);
  const fee = brokerage(price);
  return { tax, registration, fee, total: tax + registration + fee };
}

export function upgradePlan(now: HomeNow, funds: Funds, target: { price: number; areaSqm: number; region: string }) {
  const sale = saleProceeds(now);
  const buy = buyingCosts(target.price, target.areaSqm);
  const own = sale.net + funds.cash;
  const need = target.price + buy.total + funds.moving;
  const gap = need - own; // 새로 빌려야 하는 돈 (음수면 남는 돈)
  const loan = loanLimit(target.price, target.region, funds.income, funds.otherYearly, funds.ratePct);
  const newLoan = Math.max(0, gap);
  return {
    sale, buy, own, need, gap, loan, newLoan,
    possible: gap <= loan.limit,
    shortage: Math.max(0, gap - loan.limit),
    monthly: Math.round(monthlyPayment(newLoan, funds.ratePct)),
    /** 집값과 무관하게 옮기는 데 사라지는 돈 */
    switching: sale.gains.tax + sale.fee + buy.total + funds.moving,
    /** 대출이 늘어 해마다 더 내는 이자 */
    extraInterest: Math.round((Math.max(0, newLoan - now.loan) * funds.ratePct) / 100),
    disposalYears: isRegulated(now.region) && isRegulated(target.region) ? 2 : 3,
  };
}
export type UpgradePlan = ReturnType<typeof upgradePlan>;

/** 만원 → "3억 5,000만원" */
export function won(manwon: number) {
  const v = Math.round(Math.abs(manwon)), uk = Math.floor(v / 10000), rest = v % 10000;
  const text = uk && rest ? `${uk}억 ${rest.toLocaleString()}만원` : uk ? `${uk}억원` : `${rest.toLocaleString()}만원`;
  return manwon < 0 ? `-${text}` : text;
}
