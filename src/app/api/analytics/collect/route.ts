import { after, NextRequest, NextResponse } from "next/server";
import { MEMBER_COOKIE } from "@/lib/memberStore";
import { flushPageViews, recordPageView } from "@/lib/siteAnalytics";

export const dynamic = "force-dynamic";

const BOT = /bot|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit|kakaotalk-scrap|yeti|daum|bingpreview|curl|wget|python|node-fetch|axios/i;

/** 페이지 조회 1건을 받는다 (navigator.sendBeacon). 응답은 항상 204로 짧게 끝낸다. */
export async function POST(request: NextRequest) {
  // 로컬 개발 서버의 방문은 운영 통계에 섞이지 않게 버린다 (ANALYTICS_DEV=1 이면 개발 중에도 집계).
  if (process.env.NODE_ENV !== "production" && process.env.ANALYTICS_DEV !== "1") return new NextResponse(null, { status: 204 });
  const ua = request.headers.get("user-agent") || "";
  if (BOT.test(ua)) return new NextResponse(null, { status: 204 });
  // 다른 사이트에서 보낸 요청은 받지 않는다.
  const origin = request.headers.get("origin");
  if (origin && origin !== request.nextUrl.origin && origin !== "https://"+request.headers.get("host")) return new NextResponse(null, { status: 204 });
  if(Number(request.headers.get("content-length"))>64000)return new NextResponse(null,{status:413});
  let body: Record<string, unknown> = {};
  try { body = JSON.parse(await request.text()); } catch { return new NextResponse(null, { status: 204 }); }
  if(!body||typeof body!=="object")return new NextResponse(null,{status:204});
  const vid = typeof body.vid === "string" && /^[a-zA-Z0-9_-]{8,40}$/.test(body.vid) ? body.vid.slice(0, 16) : null;
  if (!vid) return new NextResponse(null, { status: 204 });
  const device = /iPad|Tablet/i.test(ua) ? "tablet" : /Mobi|Android|iPhone/i.test(ua) ? "mobile" : "desktop";
  const member = request.cookies.has(MEMBER_COOKIE);
  const now = Date.now();
  // 브라우저가 모아 보낸 조회 묶음 (예전 단건 형식도 받는다). 한 번에 30건, 하루 전 기록까지만 받는다.
  const views = (Array.isArray(body.views) ? body.views : [body]).slice(0, 30) as Record<string, unknown>[];
  for (const view of views) {
    if(!view||typeof view!=="object")continue;
    const rawPath = typeof view.path === "string" ? view.path : "";
    if (!rawPath.startsWith("/") || /^\/(admin|api|_next)/.test(rawPath)) continue;
    const at = typeof view.at === "number" && view.at <= now && now - view.at < 86400000 ? view.at : now;
    let referrer = "직접 방문";
    if (typeof view.referrer === "string" && view.referrer) {
      try {
        const host = new URL(view.referrer).hostname.replace(/^www\./, "").replace(/^m\./, "");
        if (host && host !== request.nextUrl.hostname && host !== "localhost") referrer = host.slice(0, 60);
      } catch { /* 잘못된 주소는 직접 방문으로 본다 */ }
    }
    recordPageView({ vid, path: rawPath.split(/[?#]/)[0].slice(0, 80) || "/", referrer, device, isNew: view.isNew === true, member, at });
  }
  after(() => flushPageViews());
  return new NextResponse(null, { status: 204 });
}
