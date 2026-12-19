import type { Metadata, Viewport } from "next";
import "./globals.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0f172a" },
  ],
  viewportFit: "cover",
};

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://findnow.co.kr";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "찾아줘 — 전국 아파트 실거래가·재개발 지도·청약 캘린더",
    template: "%s | 찾아줘",
  },
  description:
    "전국 22,000+ 아파트 실거래가 비교 및 전월세 시세, 전국 재개발 구역 단계별 분석, 청약홈 분양 캘린더를 한 곳에서 직관적으로 찾아보세요.",
  keywords: [
    "부동산",
    "아파트 실거래가",
    "아파트 시세",
    "재개발 구역",
    "정비사업",
    "청약 캘린더",
    "분양 정보",
    "부동산 계산기",
    "초품아 아파트",
    "찾아줘",
  ],
  authors: [{ name: "찾아줘 (FindNow)" }],
  openGraph: {
    title: "찾아줘 — 전국 아파트 실거래가·재개발 지도·청약 캘린더",
    description:
      "전국 22,000+ 아파트 실거래가 비교 및 전월세 시세, 전국 재개발 구역 단계별 분석, 청약홈 분양 캘린더를 한 곳에서 확인하세요.",
    url: SITE_URL,
    siteName: "찾아줘",
    locale: "ko_KR",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "찾아줘 — 내가 찾는 부동산 정보, 한 곳에서",
    description:
      "전국 아파트 실거래가 비교, 전국 재개발 지도, 분양 캘린더를 한눈에.",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "찾아줘",
  },
  formatDetection: {
    telephone: false,
  },
  verification: {
    other: {
      "naver-site-verification": "d5133e83e302f14baf7a807c94e14339cf421c1d",
    },
  },
};

import MobileBottomNav from "@/components/MobileBottomNav";
import WatchlistComparePanelWrapper from "@/components/WatchlistComparePanelWrapper";
import SiteFooter from "@/components/SiteFooter";
import MembershipBootstrap from "@/components/MembershipBootstrap";
import VisitTracker from "@/components/VisitTracker";
import AuthSessionSync from "@/components/AuthSessionSync";
import Script from "next/script";

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ko" className="h-full antialiased">
      <head>
        <Script
          id="kakao-maps-sdk"
          src={`//dapi.kakao.com/v2/maps/sdk.js?appkey=${process.env.NEXT_PUBLIC_KAKAO_JS_KEY || process.env.NEXT_PUBLIC_KAKAO_MAP_KEY || "99678f56cdcf668879cad358db1939be"}&autoload=false&libraries=services,clusterer`}
          strategy="beforeInteractive"
        />
      </head>
      <body className="min-h-full flex flex-col font-sans pb-16 md:pb-0">
        <MembershipBootstrap />
        <VisitTracker />
        <AuthSessionSync />
        <main className="flex-1 flex flex-col">{children}</main>
        <SiteFooter />
        <MobileBottomNav />
        {/* P2: 관심단지·비교 플로팅 패널 (전 페이지 공통) */}
        <WatchlistComparePanelWrapper />
      </body>
    </html>
  );
}

