"use client";

export interface ApartmentTransactionsPayload {
  trades: any[];
  rents: any[];
  rights: any[];
  coverageAvailable: boolean;
  coverageComplete: boolean;
}

const memoryCache = new Map<string, Promise<ApartmentTransactionsPayload>>();
const STORAGE_PREFIX = "findnow:r2-transactions:v4:";
const STORAGE_TTL_MS = 15 * 60 * 1000;
const MARKER_PRICE_CACHE_KEY = "findnow:r2-marker-prices:v7";

export interface CachedMarkerTrade {
  rightsOnly?: boolean;
  amount: number;
  tradeCount?: number;
  monthlyRent: number;
  areaSqm: number;
  pyeong: number;
  dealDate: string;
  floor: number | null;
}

export interface CachedMarkerPrice {
  sale: CachedMarkerTrade | null;
  jeonse: CachedMarkerTrade | null;
  wolse: CachedMarkerTrade | null;
}

export function getCachedApartmentMarkerPrice(id: string): CachedMarkerPrice | null {
  try {
    const raw = localStorage.getItem(MARKER_PRICE_CACHE_KEY);
    if (!raw) return null;
    const entries = JSON.parse(raw) as Record<string, { price?: CachedMarkerPrice | null; savedAt?: number }>;
    const entry = entries[id];
    if (!entry?.savedAt || Date.now() - entry.savedAt > 7 * 24 * 60 * 60 * 1000) return null;
    return entry.price || null;
  } catch {
    return null;
  }
}

export function getCachedApartmentMarkerPricesMap(ids: string[]): Record<string, CachedMarkerPrice | null> {
  const result: Record<string, CachedMarkerPrice | null> = {};
  if (!ids.length) return result;
  const now = Date.now();
  const maxAge = 7 * 24 * 60 * 60 * 1000;
  for (const key of [MARKER_PRICE_CACHE_KEY, "findnow:r2-marker-prices:v9"]) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const entries = JSON.parse(raw) as Record<string, { price?: CachedMarkerPrice | null; savedAt?: number }>;
      for (const id of ids) {
        if (result[id] !== undefined) continue;
        const entry = entries[id];
        if (entry?.savedAt && now - entry.savedAt <= maxAge) {
          result[id] = entry.price ?? null;
        }
      }
    } catch {
      // Ignore storage read errors
    }
  }
  return result;
}

export function rememberApartmentMarkerPrices(prices: Record<string, CachedMarkerPrice | null>) {
  try {
    const raw = localStorage.getItem(MARKER_PRICE_CACHE_KEY);
    const entries = raw ? JSON.parse(raw) as Record<string, any> : {};
    const savedAt = Date.now();
    for (const [id, price] of Object.entries(prices)) {
      entries[id] = { price, savedAt, complete: true };
    }
    const recent = Object.entries(entries)
      .filter(([, entry]) => entry?.savedAt && savedAt - entry.savedAt <= 7 * 24 * 60 * 60 * 1000)
      .sort(([, left], [, right]) => right.savedAt - left.savedAt)
      .slice(0, 1500);
    localStorage.setItem(MARKER_PRICE_CACHE_KEY, JSON.stringify(Object.fromEntries(recent)));
  } catch {
    // Price snapshots are an optimization; the R2 request remains the source of truth.
  }
}

function readStored(id: string): ApartmentTransactionsPayload | null {
  try {
    const raw = sessionStorage.getItem(`${STORAGE_PREFIX}${id}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt?: number; data?: ApartmentTransactionsPayload };
    if (!parsed.savedAt || Date.now() - parsed.savedAt > STORAGE_TTL_MS || !parsed.data) {
      sessionStorage.removeItem(`${STORAGE_PREFIX}${id}`);
      return null;
    }
    return parsed.data;
  } catch {
    return null;
  }
}

function store(id: string, data: ApartmentTransactionsPayload) {
  if (!data.coverageAvailable) return;
  try {
    sessionStorage.setItem(`${STORAGE_PREFIX}${id}`, JSON.stringify({ savedAt: Date.now(), data }));
  } catch {
    // Session storage can be unavailable or full; in-memory request reuse still works.
  }
}

/** Reuse a warm R2 request when navigating from a listing or map. */
export function loadApartmentTransactions(
  id: string,
  details: { name?: string; region?: string; district?: string } = {},
): Promise<ApartmentTransactionsPayload> {
  const stored = readStored(id);
  if (stored) return Promise.resolve(stored);

  const pending = memoryCache.get(id);
  if (pending) return pending;

  const query = new URLSearchParams({
    aptId: id,
    aptName: details.name || "",
    region: details.region || "",
    district: details.district || "",
    months: "60",
  });
  const request = fetch(`/api/transactions?${query.toString()}`)
    .then(async (response) => {
      if (!response.ok) throw new Error(`Transaction request failed: ${response.status}`);
      const data = await response.json();
      const payload: ApartmentTransactionsPayload = {
        trades: Array.isArray(data.trades) ? data.trades : [],
        rents: Array.isArray(data.rents) ? data.rents : [],
        rights: Array.isArray(data.rights) ? data.rights : [],
        coverageAvailable: Boolean(data.coverageAvailable),
        coverageComplete: Boolean(data.coverageComplete),
      };
      store(id, payload);
      return payload;
    })
    .catch((error) => {
      memoryCache.delete(id);
      throw error;
    });
  memoryCache.set(id, request);
  return request;
}

export function preloadApartmentTransactions(
  id: string,
  details: { name?: string; region?: string; district?: string } = {},
) {
  void loadApartmentTransactions(id, details).catch(() => undefined);
}

// ── 마커 가격 조회 (지역 단위 CDN 캐시 우선) ─────────────────────────
export type MarkerPriceTarget = { id: string; region?: string | null; areaSqm?: number };
type RegionPrices = { prices: Record<string, CachedMarkerPrice | null>; missing: string[] };
const regionRequests = new Map<string, { at: number; request: Promise<RegionPrices | null> }>();
const REGION_MEMORY_MS = 10 * 60 * 1000;

function loadRegionPrices(region: string) {
  const hit = regionRequests.get(region);
  if (hit && Date.now() - hit.at < REGION_MEMORY_MS) return hit.request;
  const request = fetch(`/api/transactions/marker-prices/region?r=${encodeURIComponent(region)}`)
    .then((r) => (r.ok ? (r.json() as Promise<RegionPrices>) : null))
    .catch(() => null);
  regionRequests.set(region, { at: Date.now(), request });
  request.then((value) => { if (!value) regionRequests.delete(region); });
  return request;
}

/**
 * 단지들의 60개월 대표 실거래가를 가져온다. 먼저 지역 묶음(GET, Vercel CDN 캐시)으로 받고,
 * 지역 인덱스로 답하지 못한 단지만 기존 POST로 계산한다. 응답 모양은 POST와 같다.
 */
export async function fetchMarkerPrices(targets: MarkerPriceTarget[], signal?: AbortSignal): Promise<{ prices: Record<string, CachedMarkerPrice | null>; resolvedIds: string[] }> {
  const prices: Record<string, CachedMarkerPrice | null> = {};
  const unique = [...new Map(targets.map((t) => [t.id, t])).values()];
  const regions = [...new Set(unique.map((t) => t.region).filter((r): r is string => Boolean(r)))];
  const regionResults = new Map(await Promise.all(regions.map(async (r) => [r, await loadRegionPrices(r)] as const)));
  const rest: MarkerPriceTarget[] = [];
  for (const t of unique) {
    const data = t.region ? regionResults.get(t.region) : null;
    if (data && Object.prototype.hasOwnProperty.call(data.prices, t.id)) prices[t.id] = data.prices[t.id];
    else rest.push(t);
  }
  for (let offset = 0; offset < rest.length; offset += 180) {
    const batch = rest.slice(offset, offset + 180);
    const response = await fetch("/api/transactions/marker-prices", {
      method: "POST", headers: { "Content-Type": "application/json" }, signal,
      body: JSON.stringify({ months: 60, apartments: batch.map((t) => ({ id: t.id, areaSqm: t.areaSqm || 0 })) }),
    });
    if (!response.ok) throw new Error(`marker-prices ${response.status}`);
    const data = (await response.json()) as { prices?: Record<string, CachedMarkerPrice | null>; resolvedIds?: string[] };
    for (const id of data.resolvedIds || []) prices[id] = data.prices?.[id] ?? null;
  }
  return { prices, resolvedIds: Object.keys(prices) };
}
