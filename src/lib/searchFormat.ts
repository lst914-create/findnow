import type { SubscriptionNotice } from "./applyhome";

/** 만원 단위 금액을 "3억 5,000만"처럼 적는다 */
export function formatManwon(value: number) {
  const uk = Math.floor(value / 10000), rest = value % 10000;
  if (!uk) return `${rest.toLocaleString()}만`;
  return rest ? `${uk}억 ${rest.toLocaleString()}만` : `${uk}억`;
}

/** 접수가 끝난 청약인지 */
export const isClosedSubscription = (notice: Pick<SubscriptionNotice, "status">) => notice.status === "마감/발표대기" || notice.status === "발표완료";
