import type { ReactNode } from "react";
import { pageMetadata } from "@/lib/seo";

// page.tsx가 "use client"라서 제목·설명·canonical은 이 layout에서 선언한다.
export const metadata = pageMetadata(
  "/redevelopment/recommend",
  "내 조건에 맞는 재개발 구역 추천 — 예산·실거주·사업 단계별",
  "투자 예산, 실거주 여부, 선호 지역과 사업 단계만 고르면 전국 재개발·재건축 정비구역 가운데 조건에 맞는 곳을 골라 초기투자금과 함께 보여 드립니다.",
);

export default function RedevelopmentRecommendLayout({ children }: { children: ReactNode }) {
  return children;
}
