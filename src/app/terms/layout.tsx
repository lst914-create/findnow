import type { ReactNode } from "react";
import { pageMetadata } from "@/lib/seo";

// 페이지별 제목·설명·canonical (기본 사이트 제목 대신 검색 결과에 이 페이지 이름이 보이도록)
export const metadata = pageMetadata(
  "/terms",
  "이용약관",
  "찾아줘 서비스 이용 조건, 유료 멤버십 결제·해지·환불과 청약철회, 게시물 관리, 책임 범위 등 이용약관을 안내합니다.",
);

export default function TermsLayout({ children }: { children: ReactNode }) {
  return children;
}
