/**
 * Google 애드센스 게시자 ID. Vercel 환경 변수 NEXT_PUBLIC_ADSENSE_CLIENT에
 * 애드센스 화면의 "ca-pub-1234567890123456"(또는 "pub-…")을 넣으면
 * /ads.txt와 모든 페이지 <head>의 애드센스 코드가 함께 켜진다. 비어 있으면 둘 다 꺼진다.
 */
const raw = (process.env.NEXT_PUBLIC_ADSENSE_CLIENT || "").trim();
const digits = raw.match(/(?:ca-)?pub-(\d{10,20})/)?.[1] || "";

/** 페이지 코드용: "ca-pub-1234567890123456" */
export const ADSENSE_CLIENT = digits ? `ca-pub-${digits}` : "";
/** ads.txt용: "pub-1234567890123456" */
export const ADSENSE_PUBLISHER = digits ? `pub-${digits}` : "";
