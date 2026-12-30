import { getIndexableApartments, SITEMAP_PAGE_SIZE } from "@/lib/aptIndex";
import { sitemapUnavailable, urlset } from "@/lib/sitemapXml";

export const dynamic = "force-dynamic";

/** /sitemap-apt-1.xml 로 들어온다 (next.config.ts의 rewrites) */
export async function GET(_request: Request, { params }: { params: Promise<{ page: string }> }) {
  const page = Number((await params).page);
  if (!Number.isInteger(page) || page < 1) return new Response("not found", { status: 404 });
  try {
    const slice = (await getIndexableApartments()).slice((page - 1) * SITEMAP_PAGE_SIZE, page * SITEMAP_PAGE_SIZE);
    if (!slice.length) return new Response("not found", { status: 404 });
    return urlset(slice.map((a) => ({ path: `/apt/${encodeURIComponent(a.id)}`, lastmod: a.lastmod })));
  } catch (error) {
    return sitemapUnavailable(error);
  }
}
