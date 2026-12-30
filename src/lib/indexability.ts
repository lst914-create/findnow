import type { Metadata } from "next";
import type { SubscriptionNotice } from "./applyhome";
import type { LedgerProject } from "./renewalLedger";

/**
 * 검색엔진에 내보낼 만큼 내용이 있는 페이지인지 판단한다.
 * 페이지의 robots 태그와 사이트맵이 같은 기준을 써야 "사이트맵에 있는데 noindex"가 생기지 않는다.
 * 여기서 빠진 페이지도 방문자는 그대로 볼 수 있다.
 */
export const NOINDEX: Pick<Metadata, "robots"> = { robots: { index: false, follow: true } };

/** 고시 원문이 있거나 공식 자료 두 곳 이상에서 단계가 확인된 정비사업 */
export function isRichProject(project: LedgerProject, reportLabels: Record<string, string>): boolean {
  if (project.notices.length > 0) return true;
  return (project.reports || []).filter((r) => reportLabels[r.source] && r.stage).length >= 2;
}

/** 최근 5년 거래가 있는 단지가 이만큼은 있어야 동네 시세를 비교할 수 있다 */
export const MIN_DONG_APTS = 5;

/** 접수가 끝난 지 1년이 안 된 공고 */
export function isRecentNotice(notice: Pick<SubscriptionNotice, "receptEndDate" | "recruitDate">, now = Date.now()): boolean {
  const end = Date.parse(notice.receptEndDate || notice.recruitDate || "");
  return Number.isFinite(end) && now - end < 365 * 86400000;
}
