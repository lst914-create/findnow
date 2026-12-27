/** 사이트 주소·이름 (canonical, JSON-LD, RSS, sitemap에서 함께 쓴다) */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://findnow.co.kr").replace(/\/+$/, "");
export const SITE_NAME = "찾아줘";
export const SITE_ALT_NAME = "FindNow";
export const SITE_DESCRIPTION =
  "전국 22,000+ 아파트 실거래가 비교 및 전월세 시세, 전국 재개발 구역 단계별 분석, 청약홈 분양 캘린더를 한 곳에서 직관적으로 찾아보세요.";
