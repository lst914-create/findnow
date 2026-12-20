import { ADSENSE_PUBLISHER } from "@/lib/adsense";

/** GET /ads.txt — 애드센스 승인된 판매자 선언. 게시자 ID가 설정돼 있을 때만 내용을 준다. */
export function GET() {
  if (!ADSENSE_PUBLISHER) return new Response("", { status: 404 });
  return new Response(`google.com, ${ADSENSE_PUBLISHER}, DIRECT, f08c47fec0942fa0\n`, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" },
  });
}
