import "server-only";
import SPARSE from "@/data/sparseApts.json";

/**
 * 거래가 너무 적은 단지와 마지막 거래일.
 * - 2021~2026년에 신고된 거래가 1~2건뿐인 100세대 미만 단지 (2026-12-31 집계)
 * - 최근 거래가 모자라 요약 문장(aptInsights.ts)이 하나도 안 나오는 단지 (2027-01-02, scripts/build-sparse-apts.cjs)
 * 보여 줄 내용이 거의 없어 검색 결과에서만 뺀다. 그 뒤로 새 거래가 신고되면 자동으로 다시 검색 대상이 된다.
 */
export function isSparseApt(id: string, lastDeal: string | null | undefined): boolean {
  const known = (SPARSE as Record<string, string>)[id];
  return Boolean(known) && (!lastDeal || lastDeal <= known);
}
