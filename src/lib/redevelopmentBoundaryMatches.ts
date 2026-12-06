import { createHash } from "node:crypto";
import { REDEVELOPMENT_DATA, type RedevelopmentZone } from "@/lib/redevelopment";
import { getR2JsonObject, listR2TransactionObjectKeys, putR2JsonObject } from "@/lib/r2TransactionArchive";

export type BoundaryReviewStatus = "needs_review" | "confirmed" | "rejected";
export type BoundaryMatchRecord = {
  id: string;
  tileKey: string;
  layerId: string;
  layerName: string;
  sourceFeatureId: string | null;
  sourceName: string;
  sourceAttributes: Record<string, string>;
  geometryHash: string;
  centroid: { lat: number; lng: number } | null;
  candidateZoneIds: string[];
  autoMatchStatus: "matched" | "ambiguous" | "unmatched";
  autoMatchedZoneId: string | null;
  matchedZoneId: string | null;
  reviewStatus: BoundaryReviewStatus;
  firstSeenAt: string;
  lastSeenAt: string;
  reviewedAt: string | null;
};
export type BoundaryFeatureInput = { feature: any; layerId: string; layerName: string };
export type BoundaryTile = { schemaVersion: 1; tileKey: string; updatedAt: string; features: BoundaryMatchRecord[] };

const ROOT = "redevelopment/boundary-matches/v1";
const tileObjectKey = (tileKey: string) => `${ROOT}/tiles/${tileKey}.json.gz`;
export const normalizeBoundaryMatchName = (value: unknown) => String(value || "")
  .replace(/(서울특별시|서울시|재개발|재건축|정비사업|정비구역|주택재개발|주택재건축|구역)/g, "")
  .replace(/[\s·,()[\]{}_-]/g, "").toLocaleLowerCase("ko-KR");

function textFrom(properties: Record<string, unknown>, keys: string[]) {
  for (const key of keys) if (properties[key] != null && String(properties[key]).trim()) return String(properties[key]).trim();
  return "";
}

function getCentroid(geometry: any): { lat: number; lng: number } | null {
  const coordinates = geometry?.type === "Polygon" ? geometry.coordinates?.[0] : geometry?.type === "MultiPolygon" ? geometry.coordinates?.[0]?.[0] : null;
  if (!Array.isArray(coordinates) || coordinates.length === 0) return null;
  const valid = coordinates.filter((point: unknown) => Array.isArray(point) && Number.isFinite(point[0]) && Number.isFinite(point[1]));
  if (!valid.length) return null;
  return { lng: valid.reduce((sum: number, point: number[]) => sum + point[0], 0) / valid.length, lat: valid.reduce((sum: number, point: number[]) => sum + point[1], 0) / valid.length };
}

function candidateMatches(name: string, props: Record<string, unknown>) {
  const target = normalizeBoundaryMatchName(name);
  if (target.length < 2 || target === normalizeBoundaryMatchName("사업명 미확인")) return { ids: [] as string[], status: "unmatched" as const, autoMatchedZoneId: null };
  const properties = Object.values(props).filter((value) => typeof value === "string" || typeof value === "number").map(normalizeBoundaryMatchName).filter(Boolean);
  const scored = REDEVELOPMENT_DATA.map((zone: RedevelopmentZone) => {
    const zoneName = normalizeBoundaryMatchName(zone.name);
    const locality = normalizeBoundaryMatchName(zone.district);
    const localityScore = properties.some((value) => locality.length > 1 && value.includes(locality)) ? 300 : 0;
    if (target === zoneName) return { zone, score: 1000 + localityScore };
    if (zoneName.includes(target) || target.includes(zoneName)) return { zone, score: 700 + Math.min(zoneName.length, target.length) + localityScore };
    const tokens = zone.name.split(/[\s·,()[\]{}_-]+/).map(normalizeBoundaryMatchName).filter((token) => token.length >= 2);
    const matched = tokens.filter((token) => target.includes(token));
    return { zone, score: matched.length && matched.join("").length >= 3 ? matched.join("").length * 10 + localityScore : 0 };
  }).filter((entry) => entry.score > 0).sort((a, b) => b.score - a.score);
  if (!scored.length) return { ids: [] as string[], status: "unmatched" as const, autoMatchedZoneId: null };
  const topScore = scored[0].score;
  const topRows = scored.filter((entry) => entry.score === topScore);
  const top = topRows.map((entry) => entry.zone.id);
  const best = topRows[0];
  const bestName = normalizeBoundaryMatchName(best.zone.name);
  const localityVerified = properties.some((value) => normalizeBoundaryMatchName(best.zone.district).length > 1 && value.includes(normalizeBoundaryMatchName(best.zone.district)))
    || properties.some((value) => normalizeBoundaryMatchName(best.zone.region).length > 1 && value.includes(normalizeBoundaryMatchName(best.zone.region)));
  const exactName = target === bestName;
  const distinctiveContainment = Math.min(target.length, bestName.length) >= 4 && (target.includes(bestName) || bestName.includes(target));
  // Only auto-apply exact names, or distinctive name matches corroborated by region/district.
  // We still expose weaker candidates for review, but never let a generic token move a map project.
  const autoMatchedZoneId = top.length === 1 && (exactName || (distinctiveContainment && localityVerified)) ? best.zone.id : null;
  return { ids: top, status: top.length > 1 ? "ambiguous" as const : "matched" as const, autoMatchedZoneId };
}

function buildRecord(input: BoundaryFeatureInput, observedAt: string): BoundaryMatchRecord | null {
  const feature = input.feature;
  const props = feature?.properties && typeof feature.properties === "object" ? feature.properties as Record<string, unknown> : {};
  const sourceName = textFrom(props, ["NAM", "NAM_", "UQ_NM", "UQ_NM_K", "ZONE_NM", "name", "NAME"]) || "사업명 미확인";
  if (!feature?.geometry?.coordinates) return null;
  const geometryHash = createHash("sha256").update(JSON.stringify(feature.geometry)).digest("hex");
  const sourceFeatureId = String(feature.id || props.OBJECTID || props.objectid || props.PNU || props.pnu || "") || null;
  const id = createHash("sha256").update(`${input.layerId}:${sourceFeatureId || geometryHash}`).digest("hex").slice(0, 32);
  const centroid = getCentroid(feature.geometry);
  const tileKey = centroid ? `${Math.floor(centroid.lat * 100)}-${Math.floor(centroid.lng * 100)}` : `unknown-${id.slice(0, 10)}`;
  const sourceAttributes: Record<string, string> = {};
  Object.entries(props).filter(([, value]) => ["string", "number"].includes(typeof value)).slice(0, 40).forEach(([key, value]) => { sourceAttributes[key] = String(value).slice(0, 240); });
  const candidates = candidateMatches(sourceName, props);
  return { id, tileKey, layerId: input.layerId, layerName: input.layerName, sourceFeatureId, sourceName, sourceAttributes, geometryHash, centroid, candidateZoneIds: candidates.ids,
    autoMatchStatus: candidates.status, autoMatchedZoneId: candidates.autoMatchedZoneId, matchedZoneId: null, reviewStatus: "needs_review", firstSeenAt: observedAt, lastSeenAt: observedAt, reviewedAt: null };
}

export function boundaryTileKeyFor(input: BoundaryFeatureInput) { return buildRecord(input, new Date().toISOString())?.tileKey || null; }
export function boundaryMatchIdentity(input: BoundaryFeatureInput) { return buildRecord(input, new Date().toISOString())?.id || null; }
export function getBoundaryMatchSuggestion(input: BoundaryFeatureInput) {
  const row = buildRecord(input, new Date().toISOString());
  return row ? { id: row.id, autoMatchedZoneId: row.autoMatchedZoneId, candidateZoneIds: row.candidateZoneIds, autoMatchStatus: row.autoMatchStatus } : null;
}

export async function persistObservedBoundaryFeatures(inputs: BoundaryFeatureInput[], observedAt = new Date().toISOString()) {
  const grouped = new Map<string, BoundaryMatchRecord[]>();
  for (const input of inputs) {
    const row = buildRecord(input, observedAt);
    if (!row) continue;
    const rows = grouped.get(row.tileKey) || [];
    rows.push(row);
    grouped.set(row.tileKey, rows);
  }
  for (const [tileKey, observed] of grouped) {
    const key = tileObjectKey(tileKey);
    const current = await getR2JsonObject<BoundaryTile | null>(key, null);
    const records = new Map((current?.features || []).map((row) => [row.id, row]));
    let changed = false;
    for (const row of observed) {
      const old = records.get(row.id);
      const geometryChanged = Boolean(old && old.geometryHash !== row.geometryHash);
      const next = old ? {
        ...row,
        firstSeenAt: old.firstSeenAt,
        // A boundary geometry change invalidates an earlier visual confirmation.
        matchedZoneId: geometryChanged ? null : old.matchedZoneId,
        reviewStatus: geometryChanged ? "needs_review" : old.reviewStatus,
        reviewedAt: geometryChanged ? null : old.reviewedAt,
        lastSeenAt: old.lastSeenAt,
      } : row;
      if (!old || geometryChanged || old.autoMatchedZoneId !== next.autoMatchedZoneId || old.sourceName !== next.sourceName || Date.parse(observedAt) - Date.parse(old.lastSeenAt) >= 24 * 60 * 60 * 1000) {
        next.lastSeenAt = observedAt;
        records.set(row.id, next);
        changed = true;
      }
    }
    if (changed) await putR2JsonObject(key, { schemaVersion: 1, tileKey, updatedAt: observedAt, features: [...records.values()] } satisfies BoundaryTile);
  }
}

export async function listObservedBoundaryFeatures(): Promise<BoundaryMatchRecord[]> {
  const keys = await listR2TransactionObjectKeys(`${ROOT}/tiles/`);
  const pages = await Promise.all(keys.map((key) => getR2JsonObject<BoundaryTile | null>(key, null)));
  return pages.flatMap((page) => page?.features || []);
}

export async function loadBoundaryReviewOverrides(inputs: BoundaryFeatureInput[]) {
  const grouped = new Map<string, BoundaryFeatureInput[]>();
  for (const input of inputs) {
    const tileKey = boundaryTileKeyFor(input);
    if (!tileKey) continue;
    const rows = grouped.get(tileKey) || [];
    rows.push(input);
    grouped.set(tileKey, rows);
  }
  const overrides: Record<string, Pick<BoundaryMatchRecord, "matchedZoneId" | "reviewStatus" | "autoMatchedZoneId">> = {};
  await Promise.all([...grouped.entries()].map(async ([tileKey, tileInputs]) => {
    const tile = await getBoundaryTile(tileKey);
    if (!tile) return;
    for (const input of tileInputs) {
      const fresh = buildRecord(input, "");
      const saved = fresh ? tile.features.find((row) => row.id === fresh.id) : null;
      if (saved) overrides[saved.id] = { matchedZoneId: saved.matchedZoneId, reviewStatus: saved.reviewStatus, autoMatchedZoneId: saved.autoMatchedZoneId };
    }
  }));
  return overrides;
}

export async function getBoundaryTile(tileKey: string) { return getR2JsonObject<BoundaryTile | null>(tileObjectKey(tileKey), null); }
export async function saveBoundaryTile(tile: BoundaryTile) { await putR2JsonObject(tileObjectKey(tile.tileKey), tile); }
export function getBoundaryTileObjectKey(tileKey: string) { return tileObjectKey(tileKey); }
