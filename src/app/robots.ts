import type { MetadataRoute } from "next";

const PRIVATE_PATHS = [
  "/api/",
  "/admin/",
  "/dashboard/",
  "/membership/",
  "/field-visit/payment",
  "/inquiries",
];

export default function robots(): MetadataRoute.Robots {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://findnow.co.kr";

  return {
    rules: [
      // 비교 화면은 단지 조합마다 주소가 달라 로봇이 끝없이 열게 되므로 조합 주소만 막는다 (/compare 자체는 허용)
      { userAgent: "*", allow: "/", disallow: [...PRIVATE_PATHS, "/compare?"] },
      // 카카오톡 등에 비교 링크를 공유할 때 미리보기가 나오도록 허용
      { userAgent: ["kakaotalk-scrap", "facebookexternalhit", "Twitterbot"], allow: "/", disallow: PRIVATE_PATHS },
      // 애드센스 심사·광고용 로봇
      { userAgent: "Mediapartners-Google", allow: "/", disallow: PRIVATE_PATHS },
      // 검색 결과에 쓰이지 않는 수집 로봇. GoogleOther는 구글 검색용 Googlebot과 별개다.
      { userAgent: ["GoogleOther", "AhrefsBot", "SemrushBot", "MJ12bot", "DotBot", "DataForSeoBot"], disallow: "/" },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
