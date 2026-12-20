import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import DiagnosisClient from "./DiagnosisClient";

export const metadata: Metadata = pageMetadata(
  "/subscriptions/diagnosis",
  "나에게 딱 맞는 청약 확인하기 — 청약 가점·1순위·특별공급 진단",
  "생년월일, 결혼·부양가족, 주택 소유, 청약통장, 거주지, 소득만 입력하면 청약 가점과 민간·공공분양 1순위 여부, 신혼부부·생애최초·다자녀·신생아 특별공급 가능성을 3분 만에 진단합니다.",
);

export default function SubscriptionDiagnosisPage() {
  return <DiagnosisClient />;
}
