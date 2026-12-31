import { after, NextRequest, NextResponse } from "next/server";
import { getR2JsonObject, isR2TransactionArchiveConfigured } from "@/lib/r2TransactionArchive";
import { loadLostFound, refreshLostFound, rememberLostFound, type LostFoundItem } from "@/lib/lostFound";

export const dynamic = "force-dynamic";

/**
 * GET /api/lost-found?q=지갑&kind=지갑&sido=서울&district=성동구&all=1&limit=30&id=...
 *
 * 공공 습득물(서울 대중교통·경찰청)과 커뮤니티 "분실·발견" 글을 함께 돌려준다.
 * 기본은 아직 보관 중인 물건만. all=1이면 찾아간 물건도 포함.
 * 응답은 주소별로 CDN에 30분 보관한다. 자료는 하루 한 번 자동 작업이 모은다. 그 작업이 빠져 36시간이 지났을 때만 응답을 보낸 뒤 새로 모은다.
 */
type CommunityPost = { id: string; subBadge?: string; title: string; content: string; author: string; createdAt: string; targetType?: string; targetId?: string; targetName?: string; comments?: unknown[] };
export type NeighborPost = { id: string; title: string; excerpt: string; author: string; createdAt: string; place?: string; href: string; comments: number };

async function neighborPosts(): Promise<NeighborPost[]> {
  if (!isR2TransactionArchiveConfigured()) return [];
  const stored = await getR2JsonObject<{ posts: CommunityPost[] } | null>("customer-data/community/v1/posts.json.gz", null).catch(() => null);
  return (stored?.posts || [])
    .filter((p) => p.subBadge === "분실·발견")
    .slice(0, 40)
    .map((p) => ({
      id: p.id,
      title: p.title,
      excerpt: String(p.content || "").replace(/0\d{1,2}[-.\s]?\d{3,4}[-.\s]?\d{4}/g, "***").slice(0, 120),
      author: p.author,
      createdAt: p.createdAt,
      place: p.targetName,
      href: p.targetType === "apt" && p.targetId ? `/apt/${p.targetId}#community` : `/community`,
      comments: p.comments?.length || 0,
    }));
}

const norm = (s: string) => s.replace(/\s/g, "").toLowerCase();
const districtStem = (d: string) => d.replace(/(특별자치시|시|군|구)$/, "").replace(/^(수원|성남|고양|용인|안양|부천|안산|화성|청주|천안|전주|포항|창원)\S*/, "$1");

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const { data, stale } = await loadLostFound();
  if (stale && data) {
    after(async () => { const fresh = await refreshLostFound(data).catch(() => null); if (fresh) rememberLostFound(fresh); });
  }
  const items = data?.items || [];

  const id = sp.get("id");
  if (id) {
    const item = items.find((it) => it.id === id) || null;
    return NextResponse.json({ item, updatedAt: data?.updatedAt }, { headers: { "Cache-Control": "public, max-age=300, s-maxage=1800, stale-while-revalidate=86400" } });
  }

  const q = norm(sp.get("q") || "");
  const kind = sp.get("kind") || "";
  const sido = sp.get("sido") || "";
  const district = districtStem(sp.get("district") || "");
  /** 잃어버린 사람이 낸 분실신고만 볼 때 */
  const lostView = sp.get("view") === "lost";
  const includeClaimed = lostView || sp.get("all") === "1";
  const limit = Math.min(200, Math.max(1, Number(sp.get("limit")) || 60));

  const inRegion = (it: LostFoundItem) => (it.source === "lost") === lostView && (!sido || it.sido.split("·").includes(sido)) && (!district || it.source !== "police" || norm(it.keeper).includes(district));
  const regional = items.filter(inRegion);
  const filtered = regional.filter((it) =>
    (includeClaimed || it.status === "보관") &&
    (!kind || it.kind === kind) &&
    (!q || norm(`${it.name} ${it.kind} ${it.keeper}`).includes(q)),
  );
  const kindCounts: Record<string, number> = {};
  for (const it of regional) if (includeClaimed || it.status === "보관") kindCounts[it.kind] = (kindCounts[it.kind] || 0) + 1;

  let posts = await neighborPosts();
  if (q) posts = posts.filter((p) => norm(`${p.title} ${p.excerpt} ${p.place || ""}`).includes(q));

  return NextResponse.json(
    {
      updatedAt: data?.updatedAt ?? null,
      policeAvailable: data?.policeAvailable ?? false,
      portalAvailable: data?.portalAvailable ?? false,
      lostAvailable: data?.lostAvailable ?? false,
      total: filtered.length,
      kept: regional.filter((it) => it.status === (lostView ? "신고" : "보관")).length,
      kindCounts,
      items: filtered.slice(0, limit),
      posts: posts.slice(0, 12),
    },
    { headers: { "Cache-Control": "public, max-age=300, s-maxage=1800, stale-while-revalidate=86400" } },
  );
}
