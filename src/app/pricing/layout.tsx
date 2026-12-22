import type { ReactNode } from "react";
import { pageMetadata } from "@/lib/seo";

// 페이지별 제목·설명·canonical (기본 사이트 제목 대신 검색 결과에 이 페이지 이름이 보이도록)
export const metadata = pageMetadata(
  "/pricing",
  "요금제 안내 — PRO 멤버십·공인중개사·로컬 파트너",
  "찾아줘 PRO 멤버십과 공인중개사·로컬 파트너 요금제를 비교하세요. 카드·휴대폰·가상계좌·계좌이체로 결제하면 바로 이용 기간이 시작됩니다.",
);

export default function PricingLayout({ children }: { children: ReactNode }) {
  return children;
}
