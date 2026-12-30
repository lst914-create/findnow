import "server-only";
import SPARSE from "@/data/sparseApts.json";

/**
 * 2021~2026년에 신고된 거래가 1~2건뿐인 100세대 미만 단지와 마지막 거래일 (2026-12-31 집계).
 * 보여 줄 내용이 거의 없어 검색 결과에서만 뺀다. 그 뒤로 새 거래가 신고되면 자동으로 다시 검색 대상이 된다.
 */
export function isSparseApt(id: string, lastDeal: string | null | undefined): boolean {
  const known = (SPARSE as Record<string, string>)[id];
  return Boolean(known) && (!lastDeal || lastDeal <= known);
}
