import FieldVisitClient from "@/components/FieldVisitClient";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata(
  "/field-visit",
  "임장 요청 — 공인중개사가 대신 가 보고 사진 보고서로",
  "직접 가 보기 어려운 아파트·빌라·재개발 구역의 임장을 요청하세요. 공인중개사가 현장을 방문해 사진과 함께 교통, 주변 환경, 관리 상태를 보고서로 알려 드립니다. 기본 99,000원, 고급 199,000원.",
);

export default function FieldVisitPage() {
  return <FieldVisitClient />;
}
