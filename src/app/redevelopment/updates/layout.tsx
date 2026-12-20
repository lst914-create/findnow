import type { ReactNode } from "react";
import { pageMetadata } from "@/lib/seo";

// page.tsx가 "use client"라서 제목·설명·canonical은 이 layout에서 선언한다.
export const metadata = pageMetadata(
  "/redevelopment/updates",
  "전국 정비사업 고시공고·정비구역 온비드 공매",
  "전국 재개발·재건축 정비사업의 구역 지정, 사업시행·관리처분 인가 등 고시공고와 정비구역 안 온비드 공매 물건을 모아 보여 드립니다.",
);

export default function RedevelopmentUpdatesLayout({ children }: { children: ReactNode }) {
  return children;
}
