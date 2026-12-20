import type { ReactNode } from "react";
import { pageMetadata } from "@/lib/seo";

// page.tsx가 "use client"라서 제목·설명·canonical은 이 layout에서 선언한다.
export const metadata = pageMetadata(
  "/redevelopment/briefing",
  "임장 루트·정비구역 브리핑 — 재개발 현장 답사 준비",
  "임장 갈 재개발·재건축 정비구역을 골라 동선과 구역별 사업 단계, 위치, 핵심 정보를 한 장의 브리핑으로 정리하세요.",
);

export default function RedevelopmentBriefingLayout({ children }: { children: ReactNode }) {
  return children;
}
