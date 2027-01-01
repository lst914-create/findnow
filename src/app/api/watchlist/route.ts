import { NextRequest, NextResponse } from "next/server";
import { accountFromRequest, accountStoreConfigured } from "@/lib/accountStore";
import { syncWatchlist, type WatchRequest } from "@/lib/watchlistServer";

export const dynamic = "force-dynamic";

const sameOrigin = (request: NextRequest) => {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try { return new URL(origin).host === request.headers.get("host"); } catch { return false; }
};

/** 로그인한 회원의 관심 단지를 저장하고, 마지막으로 확인한 뒤 새로 나온 매매 거래를 돌려준다. */
export async function POST(request: NextRequest) {
  if (!accountStoreConfigured()) return NextResponse.json({ error: "저장소 설정이 없습니다." }, { status: 503 });
  if (!sameOrigin(request)) return NextResponse.json({ error: "요청 출처를 확인해 주세요." }, { status: 403 });
  const account = await accountFromRequest(request);
  if (!account) return NextResponse.json({ error: "로그인이 필요합니다." }, { status: 401 });
  const body = (await request.json().catch(() => null)) as WatchRequest | null;
  try {
    return NextResponse.json({ items: await syncWatchlist(account.id, body || {}) }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("[watchlist]", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "관심 단지를 저장하지 못했습니다. 잠시 뒤 다시 시도해 주세요." }, { status: 503 });
  }
}
