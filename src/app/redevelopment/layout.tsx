import type { ReactNode } from "react";
import { pageMetadata } from "@/lib/seo";

// page.tsx가 "use client"라서 제목·설명·canonical은 이 layout에서 선언한다.
export const metadata = pageMetadata(
  "/redevelopment",
  "전국 재개발·재건축 구역 지도 — 단계별 분석·초기투자금 비교",
  "전국 220여 개 재개발·재건축 정비구역을 지도에서 한눈에 비교하세요. 사업 진행 단계, 대지지분 평당가, 초기투자금, 내 조건에 맞는 구역 추천까지 바로 확인할 수 있습니다.",
);

export default function RedevelopmentLayout({ children }: { children: ReactNode }) {
  return children;
}
