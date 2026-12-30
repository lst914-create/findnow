import { GLOSSARY_UPDATED } from "@/data/glossary";
import { getIndexableApartments, SITEMAP_PAGE_SIZE } from "@/lib/aptIndex";
import { getAllInsightArticles } from "@/lib/insightStore";
import { sitemapIndex, sitemapUnavailable } from "@/lib/sitemapXml";

export const dynamic = "force-dynamic";

const latest = (dates: string[]) => dates.filter(Boolean).sort().at(-1)?.slice(0, 10);

/** 사이트맵 인덱스. 전국 거래 단지를 1만 개씩 sitemap-apt-1.xml, -2.xml … 로 나눈다. */
export async function GET() {
  try {
    const [apts, articles] = await Promise.all([getIndexableApartments(), getAllInsightArticles()]);
    return sitemapIndex([
      { path: "/sitemap-pages.xml" },
      { path: "/sitemap-insights.xml", lastmod: latest([new Date(GLOSSARY_UPDATED).toISOString(), ...articles.map((a) => new Date(a.updatedAt).toISOString())]) },
      { path: "/sitemap-regions.xml" },
      { path: "/sitemap-subscriptions.xml" },
      { path: "/sitemap-dongs.xml" },
      { path: "/sitemap-redevelopment.xml" },
      ...Array.from({ length: Math.ceil(apts.length / SITEMAP_PAGE_SIZE) }, (_, i) => ({ path: `/sitemap-apt-${i + 1}.xml`, lastmod: latest(apts.slice(i * SITEMAP_PAGE_SIZE, (i + 1) * SITEMAP_PAGE_SIZE).map(a => a.lastmod)) })),
    ]);
  } catch (error) {
    return sitemapUnavailable(error);
  }
}
