import type { Metadata } from "next";
import { Suspense } from "react";
import CommuteFinderClient from "@/components/CommuteFinderClient";

export const metadata: Metadata = {
  title: "직장 근처 아파트 찾기 — 회사까지 통근 시간·예산으로 검색",
  description:
    "다니는 회사를 검색하고 예산·통근 시간·평형을 고르면, 실거래가 기준으로 조건에 맞는 아파트를 자동차 통근 시간 순으로 찾아 드립니다. 대출을 포함한 구매 가능 금액도 함께 계산해 보세요.",
  alternates: { canonical: "/commute" },
};

export default function CommutePage() {
  return (
    <Suspense>
      <CommuteFinderClient />
    </Suspense>
  );
}
