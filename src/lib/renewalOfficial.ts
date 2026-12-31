// 공식 사업 목록(정비몽땅·경기도청·인천·부산 정비사업 현황) 기준 보정을 지도 자료와 사업 원장에 덧씌운다.
// - closed: 공식 목록에서 조합해산·청산·준공·이전고시로 끝난 사업 → 지도에서 뺀다
// - stage:  공식 단계가 지도 단계보다 앞선 사업 → 공식 단계로 올린다
// - 직접 정리 목록(REDEVELOPMENT_DATA)에서 빠진 구역에만 기대던 사업(경계·공식 자료 없음) → 숨긴다
//   (생성 데이터로 만든 구역·준공 구역이 R2 원장 재생성 전까지 남아 있지 않게)
// 보정표는 src/lib/renewalOfficialOverrides.json (2026-12-22 전수 대조, redevelopment-coverage-2026-12-22.md).
import data from "./renewalOfficialOverrides.json";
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

type ViewLike = {
  settled?: Record<string, string>;
  catalog?: {id: string; site?: string; name: string; region: string; type: string; stage: string}[];
  registry: Record<string, {uid: string; stage: string; site?: string}>;
  hidden: string[];
  markers: {id: string; name: string; type: string; stage: string; latest: {id: string; issuer: string; date: string; title: string; url: string}; point: {lat: number; lng: number}}[];
};

export function applyOfficialToView<T extends ViewLike>(view: T): T {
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
  const resolve = (id: string) => db.redirects?.[id] || id;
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
    if (!p || (overrides.stage[raw] && ahead({stage: p.stage, settled: Boolean(p.stageSource)}, fix.stage))) continue;
    // 공식 단계를 원장 단계로 쓰고, 상세 시트가 근거로 보여 줄 공식 자료 행을 맨 앞에 둔다
    projects[id] = {...p, stage: fix.stage, stageDate: fix.date || undefined, reports: [report(fix), ...(p.reports || []).filter((r) => r.stage !== fix.stage || r.source !== report(fix).source)]};
  }
  return {...db, projects};
}
