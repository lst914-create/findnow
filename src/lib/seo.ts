import type { Metadata } from "next";

/** 네이버 서치어드바이저 등이 RSS를 찾도록 모든 페이지 <head>에 넣는 링크. alternates를 덮어쓰는 페이지도 함께 넣어야 사라지지 않는다. */
export const RSS_ALTERNATE = { "application/rss+xml": [{ url: "/rss.xml", title: "찾아줘 부동산 가이드·뉴스" }] };

/**
 * 페이지별 제목·설명·canonical. 루트 layout의 metadataBase로 canonical은 https://findnow.co.kr/... 절대 주소가 된다.
 * layout.tsx에 쓰면 하위 경로도 이 canonical을 물려받으므로, 하위 페이지는 각자 pageMetadata를 선언해야 한다.
 */
export function pageMetadata(path: string, title: string, description: string): Metadata {
  return {
    // 폴더 layout이 문자열 제목을 쓰면 루트의 "%s | 찾아줘" 꼬리말이 하위 페이지로 이어지지 않으므로, 꼬리말을 직접 붙이고 template도 다시 넘겨준다
    title: { absolute: `${title} | 찾아줘`, template: "%s | 찾아줘" },
    description,
    alternates: { canonical: path, types: RSS_ALTERNATE },
    openGraph: { title: `${title} | 찾아줘`, description, url: path, siteName: "찾아줘", locale: "ko_KR", type: "website" },
  };
}
