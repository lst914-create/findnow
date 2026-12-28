import { RSS_ALTERNATE } from "@/lib/seo";
import { ADSENSE_CLIENT } from "@/lib/adsense";
import type { Metadata, Viewport } from "next";
import "./globals.css";
import { SITE_ALT_NAME, SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";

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

// 검색엔진이 사이트 이름(찾아줘 / FindNow)과 운영 주체를 알아보도록 넣는 구조화 데이터
const SITE_JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      name: SITE_NAME,
      alternateName: [SITE_ALT_NAME, "찾아줘 부동산"],
      url: `${SITE_URL}/`,
      description: SITE_DESCRIPTION,
      inLanguage: "ko-KR",
      publisher: { "@id": `${SITE_URL}/#organization` },
      potentialAction: {
        "@type": "SearchAction",
        target: { "@type": "EntryPoint", urlTemplate: `${SITE_URL}/search?q={search_term_string}` },
        "query-input": "required name=search_term_string",
      },
    },
    {
      "@type": "Organization",
      "@id": `${SITE_URL}/#organization`,
      name: SITE_NAME,
      alternateName: SITE_ALT_NAME,
      legalName: "정품온리원",
      url: `${SITE_URL}/`,
      logo: `${SITE_URL}/opengraph-image`,
      email: "lst914@gmail.com",
      contactPoint: {
        "@type": "ContactPoint",
        contactType: "customer support",
        email: "lst914@gmail.com",
        availableLanguage: "Korean",
      },
    },
  ],
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "찾아줘 — 전국 아파트 실거래가·재개발 지도·청약 캘린더",
    template: "%s | 찾아줘",
  },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  // 네이버 서치어드바이저 등이 RSS를 찾도록 모든 페이지 <head>에 알린다
  alternates: { types: RSS_ALTERNATE },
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
      // 애드센스 사이트 소유 확인용 메타 태그 (게시자 ID가 있을 때만)
      ...(ADSENSE_CLIENT ? { "google-adsense-account": ADSENSE_CLIENT } : {}),
    },
  },
};

import MobileBottomNav from "@/components/MobileBottomNav";
import WatchlistComparePanelWrapper from "@/components/WatchlistComparePanelWrapper";
import SiteFooter from "@/components/SiteFooter";
import MembershipBootstrap from "@/components/MembershipBootstrap";
import VisitTracker from "@/components/VisitTracker";
import AuthSessionSync from "@/components/AuthSessionSync";
import PendingPlanResume from "@/components/PendingPlanResume";
import Script from "next/script";
import CanonicalLink from "@/components/CanonicalLink";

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
        <CanonicalLink />
        {/* 애드센스 코드: next/script가 아닌 일반 태그여야 애드센스 크롤러가 초기 HTML에서 찾는다 */}
        {ADSENSE_CLIENT && (
          <script async src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT}`} crossOrigin="anonymous" />
        )}
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(SITE_JSON_LD).replace(/</g, "\\u003c") }} />
      </head>
      <body className="min-h-full flex flex-col font-sans pb-16 md:pb-0">
        <MembershipBootstrap />
        <VisitTracker />
        <AuthSessionSync />
        <PendingPlanResume />
        <main className="flex-1 flex flex-col">{children}</main>
        <SiteFooter />
        <MobileBottomNav />
        {/* P2: 관심단지·비교 플로팅 패널 (전 페이지 공통) */}
        <WatchlistComparePanelWrapper />
      </body>
    </html>
  );
}

