// 공식 사업 목록(정비몽땅·경기도청·인천·부산 정비사업 현황) 기준 보정을 지도 자료와 사업 원장에 덧씌운다.
// - closed: 공식 목록에서 조합해산·청산·준공·이전고시로 끝난 사업 → 지도에서 뺀다
// - stage:  공식 단계가 지도 단계보다 앞선 사업 → 공식 단계로 올린다
// - 직접 정리 목록(REDEVELOPMENT_DATA)에서 빠진 구역에만 기대던 사업(경계·공식 자료 없음) → 숨긴다
//   (생성 데이터로 만든 구역·준공 구역이 R2 원장 재생성 전까지 남아 있지 않게)
// 보정표는 src/lib/renewalOfficialOverrides.json (2026-12-22 전수 대조, redevelopment-coverage-2026-12-22.md).
import data from "./renewalOfficialOverrides.json";
import zoneOfficial from "./zoneOfficial.json";
import {normalizeRenewalStage} from "./renewalStage";
import {REDEVELOPMENT_DATA, REDEVELOPMENT_STAGES_ORDER} from "./redevelopment";
import type {Ledger, LedgerProject} from "./renewalLedger";

// 직접 정리 구역의 현재 단계 (ZONE_CORRECTIONS 반영). R2 원장의 사이트 단계는 마지막 재생성 시점 값이라 이것으로 맞춘다.
const siteStage = new Map(REDEVELOPMENT_DATA.map((z) => [z.id, z.status as string]));
const siteDate = new Map(REDEVELOPMENT_DATA.map((z) => [z.id, String(z.statusDate || "").replaceAll(".", "-")]));
const liveSites = new Set(siteStage.keys());
const staleSite = (site?: string) => Boolean(site && !liveSites.has(site));

type Fix = {name: string; stage: string; source: string; date?: string};
const overrides = data as {asOf: string; closed: Record<string, Fix>; stage: Record<string, Fix>};

const SOURCE_LINK: Record<string, string> = {
  "정비사업 정보몽땅": "https://cleanup.seoul.go.kr/cleanup/bsnssttus/lscrMainIndx.do",
};
const SOURCE_KEY: Record<string, string> = {"정비사업 정보몽땅": "seoulCleanup", "경기도청": "ggDistrict", "인천시 정비사업": "incheon-maintenance-monthly", "부산시 정비사업": "busan-maintenance-api", "서울시 정비사업 통계": "seoulStats"};

/** 매일 정리에서 공식 자료로 확인한 단계(stageSource)가 보정표·직접 정리 목록보다 앞서면 그 단계를 쓴다. 보정표는 만든 날에 멈춰 있기 때문이다. */
const rank = (s: string) => {const n = normalizeRenewalStage(s); return n.closed ? 99 : n.status ? REDEVELOPMENT_STAGES_ORDER.indexOf(n.status) : -1};
const ahead = (row: {stage: string; settled?: boolean}, fixed: string) => Boolean(row.settled && rank(row.stage) > rank(fixed));

/**
 * 직접 정리한 구역 ↔ 같은 구역의 공식 기록 (zoneOfficial.json, 2026-12-31 지번·경계·이름으로 전수 대조).
 * 매일 정리(scripts/renewal-settle.cjs officialPairs)가 하나로 합치면 여기 ID는 원장에서 사라지고 이 단계는 아무 일도 하지 않는다.
 */
const twins = Object.entries(zoneOfficial as Record<string, {projects: string[]}>).filter(([site]) => liveSites.has(site));

type ViewLike = {
  redirects?: Record<string, string>;
  settled?: Record<string, string>;
  catalog?: {id: string; site?: string; name: string; region: string; type: string; stage: string}[];
  registry: Record<string, {uid: string; stage: string; site?: string}>;
  hidden: string[];
  markers: {id: string; name: string; type: string; stage: string; latest: {id: string; issuer: string; date: string; title: string; url: string}; point: {lat: number; lng: number}}[];
};

/** 공식 기록을 직접 정리한 구역으로 모은다. 경계는 구역 상세로 이어지고, 따로 찍히던 표시와 목록은 뺀다. */
function foldView<T extends ViewLike>(view: T): T {
  const own = new Map((view.catalog || []).flatMap((c) => (c.site ? [[c.site, c] as const] : [])));
  const known = new Set((view.catalog || []).map((c) => c.id));
  const target = new Map(twins.flatMap(([site, t]) => {
    const c = own.get(site);
    return c ? t.projects.filter((id) => id !== c.id && known.has(id)).map((id) => [id, c] as const) : [];
  }));
  if (!target.size) return view;
  const registry = Object.fromEntries(Object.entries(view.registry).map(([key, row]) => {
    const c = target.get(row.uid);
    return [key, c ? {...row, uid: c.id, site: c.site, name: c.name, stage: c.stage} : row];
  }));
  return {
    ...view,
    registry: registry as T["registry"],
    catalog: (view.catalog || []).filter((c) => !target.has(c.id)),
    markers: view.markers.filter((m) => !target.has(m.id)),
    redirects: {...view.redirects, ...Object.fromEntries([...target].map(([id, c]) => [id, c.id]))},
  };
}

export function applyOfficialToView<T extends ViewLike>(raw: T): T {
  const view = foldView(raw);
  const closed = overrides.closed, stage = overrides.stage;
  const restage = <R extends {stage: string; site?: string}>(id: string, row: R): R => {
    const curated = row.site ? siteStage.get(row.site) : undefined;
    const now = view.settled?.[id];
    const fixed = curated || stage[id]?.stage;
    if (!fixed || (now && ahead({stage: now, settled: true}, fixed))) return now ? {...row, stage: now} : row;
    return {...row, stage: fixed};
  };
  const hidden = new Set(view.hidden || []);
  const registry: Record<string, {uid: string; stage: string; site?: string}> = {...view.registry};
  for (const [key, row] of Object.entries(view.registry)) {
    if (closed[row.uid]) hidden.add(key);
    else registry[key] = restage(row.uid, row);
  }
  const linked = new Set([...Object.values(view.registry).map((r) => r.uid), ...view.markers.map((m) => m.id)]);
  return {
    ...view,
    registry: registry as T["registry"],
    hidden: [...hidden],
    // 경계도 마커도 없이 빠진 구역 연결만 있던 사업은 목록에서 뺀다
    catalog: (view.catalog || []).filter((c) => !closed[c.id] && !(staleSite(c.site) && !linked.has(c.id))).map((c) => restage(c.id, c)),
    markers: view.markers.filter((m) => !closed[m.id]).map((m) => restage(m.id, m)),
  };
}

export function applyOfficialToLedger(db: Ledger): Ledger {
  const projects: Record<string, LedgerProject> = {...db.projects};
  const redirects: Record<string, string> = {...db.redirects};
  const siteProject = new Map(Object.values(projects).flatMap((p) => (p.sources || []).filter((s) => s.startsWith("site:")).map((s) => [s.slice(5), p.id] as const)));
  for (const [site, {projects: ids}] of twins) {
    const own = siteProject.get(site);
    if (!own || !projects[own]) continue;
    for (const id of ids) {
      const t = projects[id];
      if (!t || id === own) continue;
      const p = projects[own], join = <V,>(a: V[] = [], b: V[] = []) => [...new Set([...a, ...b])];
      projects[own] = {...p, sources: join(p.sources, t.sources), aliases: join(p.aliases, [...t.aliases, t.name]), boundaries: join(p.boundaries, t.boundaries),
        notices: join(p.notices, t.notices).sort((a, b) => (db.notices[b]?.date || "").localeCompare(db.notices[a]?.date || "")), reports: [...(p.reports || []), ...(t.reports || [])]};
      delete projects[id];
      redirects[id] = own;
      for (const [from, to] of Object.entries(db.redirects || {})) if (to === id) redirects[from] = own;
    }
  }
  const resolve = (id: string) => redirects[id] || id;
  const report = (fix: Fix) => ({source: SOURCE_KEY[fix.source] || "national", name: fix.name, stage: fix.stage, date: fix.date || "", link: SOURCE_LINK[fix.source] || ""});
  for (const [id, p] of Object.entries(projects)) {
    const sources = p.sources || [];
    if (sources.length && sources.every((s) => s.startsWith("site:") && staleSite(s.slice(5)))) delete projects[id];
    else {
      const site = sources.find((s) => s.startsWith("site:") && liveSites.has(s.slice(5)))?.slice(5);
      if (site && siteStage.get(site) !== p.stage && !ahead({stage: p.stage, settled: Boolean(p.stageSource)}, siteStage.get(site)!)) projects[id] = {...p, stage: siteStage.get(site)!, stageDate: siteDate.get(site) || undefined};
    }
  }
  for (const [raw, fix] of [...Object.entries(overrides.closed), ...Object.entries(overrides.stage)]) {
    const id = resolve(raw), p = projects[id];
    // 직접 정리한 구역은 위에서 이미 공식 기록과 대조한 단계를 쓴다
    if (!p || (overrides.stage[raw] && (p.sources || []).some((s) => s.startsWith("site:") && liveSites.has(s.slice(5)))) || (overrides.stage[raw] && ahead({stage: p.stage, settled: Boolean(p.stageSource)}, fix.stage))) continue;
    // 공식 단계를 원장 단계로 쓰고, 상세 시트가 근거로 보여 줄 공식 자료 행을 맨 앞에 둔다
    projects[id] = {...p, stage: fix.stage, stageDate: fix.date || undefined, reports: [report(fix), ...(p.reports || []).filter((r) => r.stage !== fix.stage || r.source !== report(fix).source)]};
  }
  return {...db, projects, redirects};
}
