import points from "@/lib/development-points.json";
import { nearbyRenewalZones } from "@/lib/nearbyRenewalZones";

/** 단지 주변 개발호재. 철도·도로는 scripts/build-development-points.cjs로 만든 자료, 건설은 재개발 지도의 정비사업을 쓴다. */
export const DEVELOPMENT_RADIUS_M = 1500;
export type DevelopmentItem = { name: string; detail: string; distanceM: number; href?: string };
export type DevelopmentResponse = { radiusM: number; checked: string; rail: DevelopmentItem[]; road: DevelopmentItem[]; build: DevelopmentItem[] };

type Line = { name: string; stage: string; target?: number; points: number[][] };
type Source = { checked: string; lines: Line[]; stations: [line: string, name: string, lat: number, lng: number][]; roads: Omit<Line, "target">[] };
const source = points as unknown as Source;

const meters = (lat: number, lng: number, p: number[]) => Math.hypot((p[0] - lat) * 111000, (p[1] - lng) * 111320 * Math.cos((lat * Math.PI) / 180));
const nearest = (lat: number, lng: number, list: number[][]) => list.reduce((min, p) => Math.min(min, meters(lat, lng, p)), Infinity);
const byDistance = (a: DevelopmentItem, b: DevelopmentItem) => a.distanceM - b.distanceM;
const status = (line?: Line) => [line?.stage, line?.target && `${line.target}년 개통 목표`].filter(Boolean).join(" · ");
/** "942" → "942정거장(이름 미정)", "수택" → "수택역" */
const stationName = (name: string) => (/^[\dA-Z-]+$/.test(name) ? `${name}정거장(이름 미정)` : `${name}역`);

export async function nearbyDevelopment(lat: number, lng: number, aptId?: string): Promise<DevelopmentResponse> {
  const within = (d: number) => d <= DEVELOPMENT_RADIUS_M;
  const lines = new Map(source.lines.map((l) => [l.name, l]));
  const stations = source.stations
    .map(([line, name, y, x]) => ({ line, name: `${line} ${stationName(name)}`, detail: status(lines.get(line)), distanceM: Math.round(meters(lat, lng, [y, x])) }))
    .filter((s) => within(s.distanceM));
  // 반경 안에 확인된 역이 없고 노선만 지나가면 그렇게 적는다. 역이 생긴다고도, 없다고도 말할 수 없다.
  const served = new Set(stations.map((s) => s.line));
  const passing = source.lines.filter((l) => l.points.length && !served.has(l.name))
    .map((l) => ({ name: `${l.name} 노선 통과`, detail: `${status(l)} · 정차역 위치는 자료 없음`, distanceM: Math.round(nearest(lat, lng, l.points)) }))
    .filter((l) => within(l.distanceM));
  const road = source.roads
    .map((r) => ({ name: r.name, detail: r.stage, distanceM: Math.round(nearest(lat, lng, r.points)) }))
    .filter((r) => within(r.distanceM));
  const zones = await nearbyRenewalZones(lat, lng, DEVELOPMENT_RADIUS_M, aptId);
  const build = zones
    .filter((z) => !z.includesTargetApt && ["사업시행인가", "관리처분인가", "착공"].includes(z.stage))
    .map((z) => ({ name: z.name, detail: `${z.type} · ${z.stage}`, distanceM: Math.round(z.distanceM) }));
  return {
    radiusM: DEVELOPMENT_RADIUS_M, checked: source.checked,
    rail: [...stations.map(({ name, detail, distanceM }) => ({ name, detail, distanceM })).sort(byDistance), ...passing.sort(byDistance)],
    road: road.sort(byDistance), build: build.sort(byDistance),
  };
}
