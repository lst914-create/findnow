import { NextRequest, NextResponse } from "next/server";
import { getAllSubscriptionNotices } from "@/lib/applyhome";
import { getSubscriptionDocuments } from "@/lib/subscriptionDocuments";

/** 청약 공고의 평면도 수록 자료(팸플릿·모집공고문·분양 홈페이지) 링크. 하루 동안 CDN에 보관한다. */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const notice = (await getAllSubscriptionNotices()).find((n) => n.id === id);
  if (!notice) return NextResponse.json({ documents: [] }, { status: 404 });
  const documents = await getSubscriptionDocuments(notice);
  return NextResponse.json({ documents }, {
    headers: { "Cache-Control": documents.length ? "public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400" : "public, max-age=300, s-maxage=3600" },
  });
}
