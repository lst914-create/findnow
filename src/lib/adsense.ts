/**
 * Google 애드센스 게시자 ID (공개 값). /ads.txt와 모든 페이지 <head>의 애드센스 코드·소유 확인 메타 태그에 쓰인다.
 * 바꿔야 하면 Vercel 환경 변수 NEXT_PUBLIC_ADSENSE_CLIENT("ca-pub-…" 또는 "pub-…")가 이 기본값보다 우선한다.
 */
const DEFAULT_PUBLISHER = "pub-8425825902902122";
const raw = (process.env.NEXT_PUBLIC_ADSENSE_CLIENT || DEFAULT_PUBLISHER).trim();
const digits = raw.match(/(?:ca-)?pub-(\d{10,20})/)?.[1] || "";

/** 페이지 코드용: "ca-pub-1234567890123456" */
export const ADSENSE_CLIENT = digits ? `ca-pub-${digits}` : "";
/** ads.txt용: "pub-1234567890123456" */
export const ADSENSE_PUBLISHER = digits ? `pub-${digits}` : "";
