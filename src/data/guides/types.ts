import type { InsightArticle } from "../insightArticles";

/** 기본 가이드의 본문. 제목·주소·분류는 insightArticles.ts, 공식 확인처는 articleExtras.ts에 있다. */
export type GuideBody = Pick<InsightArticle, "summary" | "keyTakeaways" | "sections"> & {
  /** 본문을 쓸 때 대조한 법령·발표와 확인한 날 */
  basis: string;
};
