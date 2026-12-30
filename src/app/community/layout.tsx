import type { ReactNode } from "react";
import { pageMetadata } from "@/lib/seo";
import { NOINDEX } from "@/lib/indexability";

// 페이지별 제목·설명·canonical (기본 사이트 제목 대신 검색 결과에 이 페이지 이름이 보이도록)
// 글이 아직 적고 첫 HTML이 비어 있어 검색 결과에는 내보내지 않는다. 글이 쌓이면 NOINDEX를 뺀다
export const metadata = { ...NOINDEX, ...pageMetadata(
  "/community",
  "부동산 커뮤니티 — 아파트·재개발·청약 이야기",
  "아파트 단지, 재개발 구역, 청약 정보를 주제로 이웃과 의견을 나누세요. 단지별 게시판에서 실거주 후기와 질문, 댓글로 정보를 주고받을 수 있습니다.",
) };

export default function CommunityLayout({ children }: { children: ReactNode }) {
  return children;
}
