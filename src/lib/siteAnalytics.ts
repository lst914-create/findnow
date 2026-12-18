import { randomBytes } from "node:crypto";
import { getR2JsonObject, isR2TransactionArchiveConfigured, listR2TransactionObjectKeys, putR2JsonObject } from "./r2TransactionArchive";

/**
 * 자체 방문자 집계 (외부 분석 도구 없음, IP·쿠키 미저장).
 * 브라우저가 만든 임의 방문자 ID(localStorage)만 받아 날짜별로 모은다.
 * 서버 인스턴스마다 자기 조각 파일(shard)에만 쓰므로 동시에 써도 서로 덮어쓰지 않는다.
 */
export const ANALYTICS_ROOT = "customer-data/analytics/v1/days";
const MAX_KEYS = 400;      // 경로·유입처 항목 상한 (넘으면 "기타")
const MAX_VISITORS = 60000;

export type DayShard = {
  day: string;
  views: number;
  visitors: string[];
  newVisitors: string[];
  memberViews: number;
  paths: Record<string, number>;
  referrers: Record<string, number>;
  devices: Record<"mobile" | "tablet" | "desktop", number>;
  hours: number[];
  updatedAt: string;
};

export type PageView = { vid: string; path: string; referrer: string; device: "mobile" | "tablet" | "desktop"; isNew: boolean; member: boolean; at: number };

const instance = randomBytes(6).toString("hex");
const shards = new Map<string, DayShard & { visitorSet: Set<string>; newSet: Set<string> }>();
let flushing: Promise<void> | null = null;
let dirty = false;

export const kstDay = (at = Date.now()) => new Date(at + 9 * 3600000).toISOString().slice(0, 10);
const kstHour = (at: number) => new Date(at + 9 * 3600000).getUTCHours();
const emptyShard = (day: string): DayShard => ({ day, views: 0, visitors: [], newVisitors: [], memberViews: 0, paths: {}, referrers: {}, devices: { mobile: 0, tablet: 0, desktop: 0 }, hours: Array(24).fill(0), updatedAt: "" });

function bump(map: Record<string, number>, key: string) {
  if (map[key] === undefined && Object.keys(map).length >= MAX_KEYS) key = "기타";
  map[key] = (map[key] || 0) + 1;
}

export function analyticsConfigured() { return isR2TransactionArchiveConfigured(); }

export function recordPageView(view: PageView) {
  const day = kstDay(view.at);
  let shard = shards.get(day);
  if (!shard) {
    shard = { ...emptyShard(day), visitorSet: new Set(), newSet: new Set() };
    shards.set(day, shard);
    // 이틀 지난 날짜는 메모리에서 비운다.
    for (const key of shards.keys()) if (key < kstDay(view.at - 2 * 86400000)) shards.delete(key);
  }
  shard.views++;
  if (shard.visitorSet.size < MAX_VISITORS) shard.visitorSet.add(view.vid);
  if (view.isNew && shard.newSet.size < MAX_VISITORS) shard.newSet.add(view.vid);
  if (view.member) shard.memberViews++;
  bump(shard.paths, view.path);
  bump(shard.referrers, view.referrer);
  shard.devices[view.device]++;
  shard.hours[kstHour(view.at)]++;
  dirty = true;
}

/** 이 인스턴스의 조각 파일을 R2에 쓴다. 겹쳐 호출되면 하나로 합친다. */
export async function flushPageViews() {
  if (!dirty || !analyticsConfigured()) return;
  if (flushing) return flushing;
  dirty = false;
  flushing = (async () => {
    for (const shard of shards.values()) {
      const { visitorSet, newSet, ...rest } = shard;
      await putR2JsonObject(`${ANALYTICS_ROOT}/${shard.day}/${instance}.json.gz`, { ...rest, visitors: [...visitorSet], newVisitors: [...newSet], updatedAt: new Date().toISOString() });
    }
  })().catch(() => { dirty = true; }).finally(() => { flushing = null; });
  return flushing;
}

/** 하루치 조각을 모두 읽어 합친다. */
export async function readDay(day: string): Promise<DayShard & { visitorIds: Set<string> }> {
  const keys = await listR2TransactionObjectKeys(`${ANALYTICS_ROOT}/${day}/`);
  const parts = (await Promise.all(keys.map((key) => getR2JsonObject<DayShard | null>(key, null)))).filter((x): x is DayShard => Boolean(x));
  const out = emptyShard(day);
  const ids = new Set<string>(), fresh = new Set<string>();
  for (const p of parts) {
    out.views += p.views; out.memberViews += p.memberViews || 0;
    p.visitors.forEach((v) => ids.add(v)); (p.newVisitors || []).forEach((v) => fresh.add(v));
    for (const [k, v] of Object.entries(p.paths)) out.paths[k] = (out.paths[k] || 0) + v;
    for (const [k, v] of Object.entries(p.referrers)) out.referrers[k] = (out.referrers[k] || 0) + v;
    for (const k of ["mobile", "tablet", "desktop"] as const) out.devices[k] += p.devices?.[k] || 0;
    p.hours?.forEach((v, i) => { out.hours[i] += v; });
  }
  return { ...out, visitors: [], newVisitors: [...fresh], visitorIds: ids, updatedAt: parts.map((p) => p.updatedAt).sort().pop() || "" };
}
