import { urlset } from "@/lib/sitemapXml";

// 애드센스·검색 품질 유지를 위해 중복 쿼리 URL, 비주제(/lost-found), 얇은 도구성 화면은 사이트맵에서 제외한다.
const PATHS = [
  "",
  "/apt",
  "/redevelopment",
  "/redevelopment/updates",
  "/subscriptions",
  "/subscriptions/calendar",
  "/subscriptions/archive",
  "/rankings",
  "/regional",
  "/insights",
  "/market-sentiment",
  "/land-permits",
  "/land-register",
  "/about",
  "/contact",
  "/data",
  "/terms",
  "/privacy",
];

export function GET() {
  return urlset(PATHS.map((path) => ({ path })));
}
