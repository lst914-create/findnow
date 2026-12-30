import type { ReactNode } from "react";
import PageGuide from "@/components/PageGuide";
import { pageMetadata } from "@/lib/seo";

// 페이지별 제목·설명·canonical (기본 사이트 제목 대신 검색 결과에 이 페이지 이름이 보이도록)
export const metadata = pageMetadata(
  "/search",
  "아파트 검색 — 지역·단지명·예산으로 전국 아파트 실거래가 찾기",
  "지역, 단지명, 역 이름, 예산과 평형을 자연스럽게 입력해 전국 아파트를 찾아보세요. 국토교통부 실거래가와 세대수·준공연도·학군·역세권 정보를 함께 비교할 수 있습니다.",
);

export default function SearchLayout({ children }: { children: ReactNode }) {
  return (
    <>
      {children}
      <PageGuide page="search" />
    </>
  );
}
