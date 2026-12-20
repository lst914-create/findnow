import type { ReactNode } from "react";
import { pageMetadata } from "@/lib/seo";

// page.tsx가 "use client"라서 제목·설명·canonical은 이 layout에서 선언한다.
export const metadata = pageMetadata(
  "/subscriptions",
  "전국 아파트 분양·청약 정보 — 특별공급·1순위·무순위(줍줍) 일정",
  "청약홈 전국 아파트 분양 일정과 특별공급·1순위·무순위(줍줍) 청약 정보를 한곳에서 확인하세요. 지역별 모집공고, 주택형별 분양가, 당첨자 발표일을 빠르게 찾아볼 수 있습니다.",
);

export default function SubscriptionsLayout({ children }: { children: ReactNode }) {
  return children;
}
