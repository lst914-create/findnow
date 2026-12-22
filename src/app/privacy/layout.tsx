import type { ReactNode } from "react";
import { pageMetadata } from "@/lib/seo";

// 페이지별 제목·설명·canonical (기본 사이트 제목 대신 검색 결과에 이 페이지 이름이 보이도록)
export const metadata = pageMetadata(
  "/privacy",
  "개인정보 처리방침",
  "찾아줘가 수집하는 개인정보 항목과 이용 목적, 보관 기간, 제3자 제공·위탁, 광고 쿠키와 이용자 권리 행사 방법을 안내합니다.",
);

export default function PrivacyLayout({ children }: { children: ReactNode }) {
  return children;
}
