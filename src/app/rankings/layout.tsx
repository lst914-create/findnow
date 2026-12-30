import type { ReactNode } from "react";
import PageGuide from "@/components/PageGuide";
import { pageMetadata } from "@/lib/seo";

// 페이지별 제목·설명·canonical (기본 사이트 제목 대신 검색 결과에 이 페이지 이름이 보이도록)
export const metadata = pageMetadata(
  "/rankings",
  "아파트 실거래 순위 — 실거래가·신고가·거래량 순위",
  "국토교통부 실거래 신고를 매일 모아 전국과 시·도, 시·군·구별 아파트 실거래가·신고가·거래량 순위를 전일, 최근 7일, 30일, 3개월 기준으로 보여 드립니다.",
);

export default function RankingsLayout({ children }: { children: ReactNode }) {
  return (
    <>
      {children}
      <PageGuide page="rankings" />
    </>
  );
}
