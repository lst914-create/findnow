import type { ZoneMarket } from "./redevelopment";

/** 만원 → "7억 2,500만" */
export function eokText(manwon: number): string {
  const eok = Math.floor(manwon / 10000), rest = Math.round(manwon % 10000);
  return [eok ? `${eok}억` : "", rest ? `${rest.toLocaleString("ko-KR")}만` : ""].filter(Boolean).join(" ") || "0";
}
/** 만원 → "7.3억" (지도·목록처럼 좁은 곳) */
export const eokShort = (manwon: number) => (manwon >= 10000 ? `${(manwon / 10000).toFixed(1).replace(/\.0$/, "")}억` : `${manwon.toLocaleString("ko-KR")}만`);
/** 집계 범위: 재건축은 그 단지, 재개발은 같은 동 */
export const marketScope = (m: ZoneMarket) => (m.mode === "apartment" ? "이 단지 아파트" : `${m.dong} 빌라·단독`);
