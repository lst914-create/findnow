import { GLOSSARY, GLOSSARY_UPDATED } from "@/data/glossary";
import { getAllInsightArticles } from "@/lib/insightStore";
import { sitemapUnavailable, urlset } from "@/lib/sitemapXml";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const articles = await getAllInsightArticles();
    const day = (value: string | number | Date) => new Date(value).toISOString().slice(0, 10);
    return urlset([
      ...articles.map((a) => ({ path: `/insights/${encodeURIComponent(a.slug)}`, lastmod: day(a.updatedAt) })),
      { path: "/insights/glossary", lastmod: day(GLOSSARY_UPDATED) },
      ...GLOSSARY.map((g) => ({ path: `/insights/glossary/${encodeURIComponent(g.slug)}`, lastmod: day(GLOSSARY_UPDATED) })),
    ]);
  } catch (error) {
    return sitemapUnavailable(error);
  }
}
