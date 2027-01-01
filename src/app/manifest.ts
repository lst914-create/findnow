import type { MetadataRoute } from "next";

/** 홈 화면에 추가했을 때의 이름과 아이콘. 아이폰은 홈 화면에 추가한 사이트만 알림을 받을 수 있다. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "찾아줘 — 아파트 실거래가·재개발·청약",
    short_name: "찾아줘",
    description: "전국 아파트 실거래가, 재개발 구역, 청약 일정을 한 곳에서 봅니다.",
    lang: "ko",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#ffffff",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
