/** 서버가 단지 페이지 첫 HTML에 넣는 실거래 요약. 브라우저 코드에서도 쓰므로 서버 전용 모듈을 import하지 않는다. */
export interface SummaryDeal {
  /** YYYY-MM-DD */
  date: string;
  /** 매매가 또는 전세 보증금 (만원) */
  amount: number;
  areaSqm: number;
  floor: number | null;
}

export interface AptSummary {
  range?:{area:number;first:string;last:string;count:number;low:number;high:number;latest:number};
  /** 상단에 크게 보여 주는 대표 평형의 최근 1개월 평균 매매가. 매매가 없으면 null */
  price: { amount: number; count: number; areaSqm: number; date: string } | null;
  /** 최근 매매 3건 (취소·입주권 제외) */
  sales: SummaryDeal[];
  /** 최근 전세 3건 */
  jeonse: SummaryDeal[];
  /** 최근 5년 안에 신고된 매매·전월세·입주권이 하나라도 있는지 */
  hasDeals: boolean;
  /** 취소되지 않은 거래 중 가장 최근 계약일. 예전에 저장된 요약에는 없을 수 있다 */
  lastDeal?: string | null;
  /** 신고 거래를 계산해 만든 단지별 설명 (aptInsights.ts) */
  insights?: string[];
  /** 이 지역 실거래를 국토교통부에서 마지막으로 받은 날 (YYYY-MM-DD) */
  asOf: string | null;
}

/** 28500 → "2억 8,500만원" */
export function manwonText(manwon: number): string {
  const total = Math.round(manwon);
  const eok = Math.floor(total / 10000);
  const rest = total % 10000;
  if (!eok) return `${rest.toLocaleString()}만원`;
  return rest ? `${eok}억 ${rest.toLocaleString()}만원` : `${eok}억원`;
}

export const dotDate = (date: string) => date.replaceAll("-", ".");
export const areaText = (sqm: number) => `전용 ${Number(sqm.toFixed(1))}㎡`;
