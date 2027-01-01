import { NextRequest, NextResponse } from "next/server";
import { accountFromRequest, accountStoreConfigured } from "@/lib/accountStore";
import { addPushSubscription, removePushSubscription } from "@/lib/watchPush";
import { sendPush, validSubscription, vapidKeys } from "@/lib/webPush";

export const dynamic = "force-dynamic";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
const sameOrigin = (request: NextRequest) => {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try { return new URL(origin).host === request.headers.get("host"); } catch { return false; }
};

async function ready(request: NextRequest) {
  if (!accountStoreConfigured()) return { error: fail("저장소 설정이 없습니다.", 503) };
  if (!sameOrigin(request)) return { error: fail("요청 출처를 확인해 주세요.", 403) };
  const account = await accountFromRequest(request);
  return account ? { account } : { error: fail("로그인이 필요합니다.", 401) };
}

/** 브라우저가 알림을 켤 때 쓰는 공개 키 */
export async function GET(request: NextRequest) {
  const { error } = await ready(request);
  if (error) return error;
  return NextResponse.json({ publicKey: (await vapidKeys()).publicKey }, { headers: { "Cache-Control": "private, no-store" } });
}

/** 이 브라우저로 알림을 받는다. 처음 켰으면 제대로 오는지 바로 알 수 있게 확인 알림을 한 번 보낸다. */
export async function POST(request: NextRequest) {
  const { account, error } = await ready(request);
  if (error) return error;
  const body = (await request.json().catch(() => null)) as { subscription?: unknown } | null;
  if (!validSubscription(body?.subscription)) return fail("이 브라우저의 알림은 지원하지 않습니다.", 400);
  const sub = body.subscription;
  const { known } = await addPushSubscription(account.id, sub);
  const result = known ? "sent" : await sendPush(sub, { title: "알림을 켰어요", body: "관심 단지에 새 매매 거래가 나오면 낮 12시쯤 알려 드릴게요.", url: "/?watch=1", tag: "welcome" });
  if (result === "gone") { await removePushSubscription(account.id, sub.endpoint); return fail("알림을 켜지 못했습니다. 잠시 뒤 다시 시도해 주세요.", 502); }
  return NextResponse.json({ ok: true });
}

/** 이 브라우저의 알림을 끈다. */
export async function DELETE(request: NextRequest) {
  const { account, error } = await ready(request);
  if (error) return error;
  const body = (await request.json().catch(() => null)) as { endpoint?: unknown } | null;
  if (typeof body?.endpoint === "string") await removePushSubscription(account.id, body.endpoint);
  return NextResponse.json({ ok: true });
}
