import { REGIONS } from "@/lib/aptIndex";
import { urlset } from "@/lib/sitemapXml";

export const dynamic = "force-dynamic";

export function GET() {
  return urlset(REGIONS.map((r) => ({ path: `/apt/region/${r.code}` })));
}
