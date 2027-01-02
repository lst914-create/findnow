import type { ReactNode } from "react";
import { pageMetadata } from "@/lib/seo";

// page.tsx가 "use client"라서 제목·설명·canonical은 이 layout에서 선언한다.
export const metadata = pageMetadata(
  "/redevelopment",
  "전국 재개발·재건축 구역 지도 — 단계별 분석·초기투자금 비교",
  "서울·경기·부산 등 전국 재개발·재건축 구역을 지도에서 찾아보세요. 정비구역 지정부터 착공까지 지금 어느 단계인지, 고시 내용과 주변 실거래가, 초기투자금을 함께 확인할 수 있습니다.",
);

export default function RedevelopmentLayout({ children }: { children: ReactNode }) {
  return children;
}
