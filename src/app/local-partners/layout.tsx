import type { ReactNode } from "react";
import { pageMetadata } from "@/lib/seo";

// 페이지별 제목·설명·canonical (기본 사이트 제목 대신 검색 결과에 이 페이지 이름이 보이도록)
export const metadata = pageMetadata(
  "/local-partners",
  "로컬 파트너 — 학원·맛집을 아파트 입주민에게 소개하기",
  "우리 동네 학원과 가게를 아파트 상세 페이지와 지도에 소개하세요. 쿠폰·이벤트 발행과 조회·문의 통계까지 로컬 파트너 혜택을 안내합니다.",
);

export default function LocalPartnersLayout({ children }: { children: ReactNode }) {
  return children;
}
