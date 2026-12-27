import { urlset } from "@/lib/sitemapXml";

const PATHS = [
  "", "/search", "/compare", "/apt", "/redevelopment", "/redevelopment/recommend", "/redevelopment/updates", "/redevelopment/updates?tab=projects", "/redevelopment/updates?tab=onbid", "/subscriptions", "/subscriptions/calendar", "/subscriptions/archive", "/rankings",
  "/regional", "/insights", "/news", "/market-sentiment", "/land-permits", "/lost-found", "/field-visit", "/upgrade", "/community", "/pricing", "/data", "/terms", "/privacy",
];

export function GET() {
  return urlset(PATHS.map((path) => ({ path })));
}
