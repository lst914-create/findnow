import type { Metadata } from "next";
import type { SubscriptionNotice } from "./applyhome";
import type { LedgerProject } from "./renewalLedger";

/**
 * 검색엔진에 내보낼 만큼 내용이 있는 페이지인지 판단한다.
 * 페이지의 robots 태그와 사이트맵이 같은 기준을 써야 "사이트맵에 있는데 noindex"가 생기지 않는다.
 * 여기서 빠진 페이지도 방문자는 그대로 볼 수 있다.
 */
export const NOINDEX: Pick<Metadata, "robots"> = { robots: { index: false, follow: true } };

/** 고시 원문이 이만큼은 있어야 사업이 걸어온 과정을 읽을 수 있다. 한두 건이면 본문이 300자 안팎이라 색인에서 뺀다. */
const MIN_PROJECT_NOTICES = 3;
export function isRichProject(project: Pick<LedgerProject, "notices">): boolean {
  return new Set(project.notices).size >= MIN_PROJECT_NOTICES;
}

/** 최근 5년 거래가 있는 단지가 이만큼은 있어야 동네 시세를 비교할 수 있다 */
export const MIN_DONG_APTS = 10;

/** 접수가 아직 끝나지 않은 공고. 지난 공고는 청약홈 원문과 다를 것이 없어 색인에서 뺀다. 마감일 당일까지 넣는다. */
export function isOpenNotice(notice: Pick<SubscriptionNotice, "receptEndDate" | "recruitDate">, now = Date.now()): boolean {
  const end = Date.parse(notice.receptEndDate || notice.recruitDate || "");
  return Number.isFinite(end) && now - end < 86400000;
}
