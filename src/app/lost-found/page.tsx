import type { Metadata } from "next";
import { Suspense } from "react";
import LostFoundClient from "@/components/LostFoundClient";
import PageGuide from "@/components/PageGuide";

export const metadata: Metadata = {
  title: "우리 동네 분실물 찾기 — 버스·택시·지하철 습득물 검색",
  description:
    "잃어버린 지갑·휴대폰·가방을 지역과 물품으로 바로 찾아보세요. 서울 버스·택시 분실센터와 전국 지하철·공항·매장에 맡겨진 습득물, 이웃이 올린 분실·발견 글을 한곳에서 확인할 수 있습니다.",
  alternates: { canonical: "/lost-found" },
};

export default function LostFoundPage() {
  return (
    <>
      <Suspense>
        <LostFoundClient />
      </Suspense>
      <PageGuide page="lostFound" />
    </>
  );
}
