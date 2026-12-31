import { getAllInsightArticles } from "@/lib/insightStore";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";

/**
 * GET /rss.xml — 네이버 서치어드바이저·RSS 리더용 피드.
 * 부동산 가이드 글을 새 글 순서로 싣는다. (뉴스 페이지는 검색 대상이 아니라 싣지 않는다)
 */
export const revalidate = 86400;

const escape = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
const cdata = (value: string) => `<![CDATA[${value.replace(/]]>/g, "]]]]><![CDATA[>")}]]>`;
/** "2026-12-18" 같은 날짜는 한국 시간 아침 7시로 본다 */
const rfc822 = (date: string) => new Date(/^\d{4}-\d{2}-\d{2}$/.test(date) ? `${date}T07:00:00+09:00` : date).toUTCString();

type Item = { title: string; link: string; description: string; date: string; category: string };

export async function GET() {
  const articles = await getAllInsightArticles().catch(() => []);

  const items: Item[] = [
    ...articles.map((article) => ({
      title: article.title,
      link: `${SITE_URL}/insights/${encodeURIComponent(article.slug)}`,
      description: article.summary,
      date: article.updatedAt || article.publishedAt,
      category: article.category,
    })),
  ]
    .filter((item) => !Number.isNaN(Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(item.date) ? `${item.date}T00:00:00Z` : item.date)))
    .sort((a, b) => Date.parse(rfc822(b.date)) - Date.parse(rfc822(a.date)))
    .slice(0, 50);

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
<title>${escape(SITE_NAME)} — 부동산 가이드</title>
<link>${SITE_URL}/</link>
<atom:link href="${SITE_URL}/rss.xml" rel="self" type="application/rss+xml" />
<description>${escape(SITE_DESCRIPTION)}</description>
<language>ko</language>
<lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
${items
  .map(
    (item) => `<item>
<title>${cdata(item.title)}</title>
<link>${escape(item.link)}</link>
<guid isPermaLink="true">${escape(item.link)}</guid>
<description>${cdata(item.description)}</description>
<category>${cdata(item.category)}</category>
<pubDate>${rfc822(item.date)}</pubDate>
</item>`,
  )
  .join("\n")}
</channel>
</rss>
`;
  return new Response(xml, {
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "public, max-age=600, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
}
