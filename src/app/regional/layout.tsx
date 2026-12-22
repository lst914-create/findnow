import type { ReactNode } from "react";
import { pageMetadata } from "@/lib/seo";

// 페이지별 제목·설명·canonical (기본 사이트 제목 대신 검색 결과에 이 페이지 이름이 보이도록)
export const metadata = pageMetadata(
  "/regional",
  "지역정보 — 우리 동네 맛집·생활 정보 지도",
  "아파트 주변 영업 중인 맛집과 생활 편의시설, 지역 소식을 지도에서 확인하세요. 시·군·구별로 동네 생활 정보를 한눈에 볼 수 있습니다.",
);

export default function RegionalLayout({ children }: { children: ReactNode }) {
  return children;
}
