import type { ReactNode } from "react";
import { pageMetadata } from "@/lib/seo";

// page.tsx가 "use client"라서 제목·설명·canonical은 이 layout에서 선언한다.
export const metadata = pageMetadata(
  "/subscriptions/calendar",
  "청약 캘린더 — 전국 아파트 청약 일정·월간 통계",
  "특별공급, 1·2순위, 무순위, 임의공급 등 공급유형별·지역별 아파트 청약 일정과 월간 통계를 달력으로 한눈에 확인하세요.",
);

export default function SubscriptionsCalendarLayout({ children }: { children: ReactNode }) {
  return children;
}
