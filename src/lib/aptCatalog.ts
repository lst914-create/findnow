"use client";

import { useEffect, useMemo, useState } from "react";
import type { Apartment } from "@/lib/apartments";
import { ALL_PARTS, unpackApartments, unpackPrice, type MapOverview, type MapRegion, type PackedApartments, type PackedPrice } from "@/lib/mapCatalogCodec";
import type { MarkerPrices } from "@/lib/markerPriceLogic";

/**
 * 브라우저에서 쓰는 단지 자료. 전국 목록(50MB)을 한꺼번에 싣지 않고 필요한 만큼만 받는다.
 * - 지도: 화면에 걸친 시·군·구만 (loadRegionApartments)
 * - 검색: 검색칸을 누를 때 전국 목록을 압축된 표로 (loadAllApartments)
 * - 비교·관심단지: 이미 본 단지는 그대로, 모르는 id만 서버에 물어본다 (useApartments)
 */
const byId = new Map<string, Apartment>();

/** 같은 요청은 한 번만 보낸다. 실패하면 잊어서 다음에 다시 시도한다. */
function once<T>(cache: Map<string, Promise<T>>, key: string, load: () => Promise<T>): Promise<T> {
  let request = cache.get(key);
  if (!request) {
    request = load();
    cache.set(key, request);
    request.catch(() => cache.delete(key));
  }
  return request;
}
async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} ${response.status}`);
  return response.json() as Promise<T>;
}

const regionsRequest = new Map<string, Promise<MapRegion[]>>();
const partRequests = new Map<string, Promise<Apartment[]>>();
const allRequest = new Map<string, Promise<Apartment[]>>();
const overviewRequest = new Map<string, Promise<{ apts: Apartment[]; cells: number[][] }>>();

export const loadMapRegions = () => once(regionsRequest, "", () => getJson<MapRegion[]>("/api/map/regions"));

/** 단지를 기억해 둔다. 같은 단지를 여러 파일에서 받아도 하나만 쓴다. */
function remember(apts: Apartment[]): Apartment[] {
  return apts.map((apt) => {
    const known = byId.get(apt.id);
    if (known) return known;
    byId.set(apt.id, apt);
    return apt;
  });
}
export const registerApartment = (apt: Apartment) => { if (apt.id && !byId.has(apt.id)) byId.set(apt.id, apt); };
export const knownApartment = (id: string): Apartment | undefined => byId.get(id);

const loadPart = (part: string) => once(partRequests, part, async () => remember(unpackApartments(await getJson<PackedApartments>(`/api/map/apts/${part}`))));
export const loadRegionApartments = (region: MapRegion) => loadPart(region.key);

/** 전국 단지 목록. 검색·조건 찾기에서만 부른다. 순서는 서버의 목록과 같다. */
export const loadAllApartments = () => once(allRequest, "", async () =>
  (await Promise.all(Array.from({ length: ALL_PARTS }, (_, i) => loadPart(`all-${i}`)))).flat());

// ── 가격 ─────────────────────────────────────────────────
const PRICE_TTL_MS = 30 * 60 * 1000;
const priceById = new Map<string, MarkerPrices | null>();
const priceRequests = new Map<string, { at: number; request: Promise<void> }>();

/** 이미 받아 둔 가격. undefined는 아직 모름, null은 거래 없음. */
export const knownPrice = (id: string): MarkerPrices | null | undefined => priceById.get(id);
export const rememberPrices = (prices: Record<string, MarkerPrices | null>) => { for (const [id, p] of Object.entries(prices)) priceById.set(id, p); };

/** 한 지역의 가격 파일을 받아 knownPrice로 볼 수 있게 한다. */
export async function loadRegionPrices(region: MapRegion): Promise<void> {
  await Promise.all(region.codes.map((code) => {
    const hit = priceRequests.get(code);
    if (hit && Date.now() - hit.at < PRICE_TTL_MS) return hit.request;
    const request = getJson<PackedPrice[]>(`/api/map/prices/${code}`).then((rows) => { for (const row of rows) priceById.set(row[0], unpackPrice(row)); });
    priceRequests.set(code, { at: Date.now(), request });
    request.catch(() => priceRequests.delete(code));
    return request;
  }));
}

/** 지도를 넓게 볼 때 쓰는 전국 대표 단지. 가격도 함께 채운다. */
export const loadMapOverview = () => once(overviewRequest, "", async () => {
  const data = await getJson<MapOverview>("/api/map/overview");
  for (const row of data.prices) if (!priceById.has(row[0])) priceById.set(row[0], unpackPrice(row));
  return { apts: remember(unpackApartments(data.apts)), cells: data.cells };
});

// ── id로 찾기 ─────────────────────────────────────────────
const idRequests = new Map<string, Promise<Apartment | undefined>>();

/** 여러 단지를 id로 찾는다. 모르는 id만 서버에 묻는다. 없는 단지는 결과에 없다. */
export async function resolveApartments(ids: string[]): Promise<Map<string, Apartment>> {
  const ask = ids.filter((id) => !byId.has(id) && !idRequests.has(id));
  if (ask.length) {
    const request = getJson<{ items: Record<string, Apartment> }>(`/api/apartment/by-ids?ids=${ask.map(encodeURIComponent).join(",")}`);
    for (const id of ask) {
      const one = request.then(({ items }) => {
        const apt = items[id];
        // 합쳐진 옛 id는 대표 단지를 가리키게 해 둔다
        if (apt) { registerApartment(apt); byId.set(id, apt); }
        return apt;
      });
      idRequests.set(id, one);
      one.catch(() => idRequests.delete(id));
    }
  }
  const found = await Promise.all(ids.map(async (id) => [id, byId.get(id) ?? await idRequests.get(id)?.catch(() => undefined)] as const));
  return new Map(found.filter((x): x is [string, Apartment] => Boolean(x[1])));
}

/** id 목록에 맞는 단지들. ready는 모두 확인이 끝났는지(없는 단지로 확인된 경우 포함). */
export function useApartments(ids: string[]): { apts: Apartment[]; ready: boolean } {
  const key = ids.join(",");
  const [checked, setChecked] = useState("");
  useEffect(() => {
    let alive = true;
    void resolveApartments(key ? key.split(",") : []).then(() => { if (alive) setChecked(key); }, () => { if (alive) setChecked(key); });
    return () => { alive = false; };
  }, [key]);
  return useMemo(() => {
    const list = key ? key.split(",") : [];
    const apts = list.map((id) => byId.get(id)).filter((a) => a !== undefined);
    return { apts, ready: checked === key || apts.length === list.length };
  }, [key, checked]);
}
