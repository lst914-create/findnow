import "server-only";
import { getAccount } from "@/lib/accountStore";
import { deleteR2Object, getR2JsonObject, listR2TransactionObjectKeys, putR2JsonObject } from "@/lib/r2TransactionArchive";
import { formatPriceToKorean } from "@/lib/representativePrice";
import { watchNews } from "@/lib/watchlistServer";
import { sendPush, type PushMessage, type PushSubscriptionInfo } from "@/lib/webPush";

// 알림을 켠 회원의 브라우저 목록과, 이미 알림으로 보낸 거래.
type PushRecord = { subs: (PushSubscriptionInfo & { createdAt: string })[]; sentIds: string[] };
const ROOT = "customer-data/push/v1/accounts/";
const LAST_RUN = "customer-data/push/v1/last-run.json.gz";
const MAX_SUBS = 10, MAX_SENT = 2000;
const keyOf = (accountId: string) => `${ROOT}${accountId}.json.gz`;
const read = (accountId: string) => getR2JsonObject<PushRecord | null>(keyOf(accountId), null);
const kst = () => new Date(Date.now() + 9 * 3600_000);

/** 이 브라우저로 알림을 받는다. 켜기 전에 나온 거래는 다시 알리지 않는다. */
export async function addPushSubscription(accountId: string, sub: PushSubscriptionInfo) {
  const record = (await read(accountId)) || { subs: [], sentIds: [] };
  const known = record.subs.some((row) => row.endpoint === sub.endpoint);
  if (!record.subs.length) record.sentIds = (await watchNews(accountId)).flatMap((item) => item.news.map((sale) => sale.id)).slice(-MAX_SENT);
  const row = { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth }, createdAt: new Date().toISOString() };
  record.subs = [...record.subs.filter((item) => item.endpoint !== sub.endpoint), row].slice(-MAX_SUBS);
  await putR2JsonObject(keyOf(accountId), record);
  return { known };
}

export async function removePushSubscription(accountId: string, endpoint: string) {
  const record = await read(accountId);
  if (!record) return;
  const subs = record.subs.filter((row) => row.endpoint !== endpoint);
  if (!subs.length) await deleteR2Object(keyOf(accountId));
  else if (subs.length !== record.subs.length) await putR2JsonObject(keyOf(accountId), { ...record, subs });
}

export const deleteAccountPush = (accountId: string) => deleteR2Object(keyOf(accountId));

type News = Awaited<ReturnType<typeof watchNews>>;
function messageFor(items: News): PushMessage {
  const count = items.reduce((sum, item) => sum + item.news.length, 0);
  if (items.length > 1) {
    const names = items.slice(0, 3).map((item) => `${item.aptName} ${item.news.length}건`).join(", ");
    return { title: `관심 단지 ${items.length}곳에 새 매매 ${count}건`, body: items.length > 3 ? `${names} 외 ${items.length - 3}곳` : names, url: "/?watch=1" };
  }
  const [item] = items, [first] = item.news;
  const detail = `${formatPriceToKorean(first.price)} · 전용 ${Number(first.areaSqm.toFixed(1))}㎡${first.floor ? ` · ${first.floor}층` : ""}`;
  return { title: `${item.aptName} 새 매매 ${count}건`, body: count > 1 ? `${detail} 외 ${count - 1}건` : detail, url: "/?watch=1" };
}

async function notifyAccount(accountId: string) {
  const record = await read(accountId);
  if (!record?.subs.length) return "none";
  const account = await getAccount(accountId);
  if (!account || account.disabled) { await deleteAccountPush(accountId); return "none"; }
  const sent = new Set(record.sentIds);
  const items = (await watchNews(accountId, { fresh: true })).map((item) => ({ ...item, news: item.news.filter((sale) => !sent.has(sale.id)) })).filter((item) => item.news.length);
  if (!items.length) return "none";
  const message = messageFor(items);
  const results = await Promise.all(record.subs.map((sub) => sendPush(sub, message)));
  const gone = new Set(record.subs.filter((_, index) => results[index] === "gone").map((sub) => sub.endpoint));
  // 보내는 동안 이용자가 켜거나 끈 것을 덮어쓰지 않게 다시 읽는다
  const now = await read(accountId);
  if (!now) return results.includes("sent") ? "sent" : "none";
  const subs = now.subs.filter((sub) => !gone.has(sub.endpoint));
  if (!subs.length) await deleteAccountPush(accountId);
  else if (gone.size || results.includes("sent")) {
    const ids = results.includes("sent") ? items.flatMap((item) => item.news.map((sale) => sale.id)) : [];
    await putR2JsonObject(keyOf(accountId), { subs, sentIds: [...now.sentIds, ...ids].slice(-MAX_SENT) });
  }
  return results.includes("sent") ? "sent" : results.includes("failed") ? "failed" : "none";
}

/** 알림을 켠 회원 모두에게 새 거래를 한 번에 묶어 알린다. 하루 한 번, 낮에만 보낸다. */
export async function sendDailyWatchPush() {
  const now = kst(), day = now.toISOString().slice(0, 10), hour = now.getUTCHours();
  if (hour < 9 || hour >= 21) return { skipped: "밤에는 보내지 않습니다." };
  if ((await getR2JsonObject<{ day: string } | null>(LAST_RUN, null))?.day === day) return { skipped: "오늘은 이미 보냈습니다." };
  await putR2JsonObject(LAST_RUN, { day });
  const ids = (await listR2TransactionObjectKeys(ROOT)).map((key) => key.slice(ROOT.length).replace(/\.json\.gz$/, ""));
  const counts: Record<string, number> = { sent: 0, none: 0, failed: 0 };
  let index = 0;
  await Promise.all(Array.from({ length: Math.min(6, ids.length) }, async () => {
    while (index < ids.length) {
      const id = ids[index++];
      const result = await notifyAccount(id).catch((error) => { console.error("[watch-push]", error instanceof Error ? error.message : error); return "failed"; });
      counts[result]++;
    }
  }));
  return { members: ids.length, ...counts };
}
