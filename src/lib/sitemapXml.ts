import { SITE_URL } from "@/lib/site";

export type SitemapEntry = { path: string; lastmod?: string };

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function render(root: "urlset" | "sitemapindex", item: "url" | "sitemap", entries: SitemapEntry[]): Response {
  const body = entries
    .map(({ path, lastmod }) => `<${item}><loc>${escape(SITE_URL + path)}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ""}</${item}>`)
    .join("\n");
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<${root} xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</${root}>\n`, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      // 자료가 하루 한 번 바뀌므로 CDN에 6시간 두고, 그 뒤에는 옛 값을 주면서 새로 만든다
      "Cache-Control": "public, max-age=600, s-maxage=21600, stale-while-revalidate=86400",
    },
  });
}

/** 주소 목록. lastmod는 실제 자료가 바뀐 날을 아는 주소에만 넣는다 (요청 시각을 넣으면 검색엔진이 lastmod를 믿지 않는다). */
export const urlset = (entries: SitemapEntry[]) => render("urlset", "url", entries);
export const sitemapIndex = (entries: SitemapEntry[]) => render("sitemapindex", "sitemap", entries);

/** 자료를 못 읽었을 때. 빈 사이트맵을 200으로 주면 주소가 사라진 것으로 읽히므로 503으로 답한다. */
export function sitemapUnavailable(error: unknown): Response {
  console.error("[sitemap]", error instanceof Error ? error.message : error);
  return new Response("sitemap temporarily unavailable", { status: 503, headers: { "Retry-After": "600", "Cache-Control": "no-store" } });
}
