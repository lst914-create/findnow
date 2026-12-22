// 공식 사업 목록(정비몽땅·경기도청·인천·부산 정비사업 현황) 기준 보정을 지도 자료와 사업 원장에 덧씌운다.
// - closed: 공식 목록에서 조합해산·청산·준공·이전고시로 끝난 사업 → 지도에서 뺀다
// - stage:  공식 단계가 지도 단계보다 앞선 사업 → 공식 단계로 올린다
// 보정표는 src/lib/renewalOfficialOverrides.json (2026-12-22 전수 대조, redevelopment-coverage-2026-12-22.md).
import data from "./renewalOfficialOverrides.json";
import type {Ledger, LedgerProject} from "./renewalLedger";

type Fix = {name: string; stage: string; source: string; date?: string};
const overrides = data as {asOf: string; closed: Record<string, Fix>; stage: Record<string, Fix>};

const SOURCE_LINK: Record<string, string> = {
  "정비사업 정보몽땅": "https://cleanup.seoul.go.kr/cleanup/bsnssttus/lscrMainIndx.do",
};
const SOURCE_KEY: Record<string, string> = {"정비사업 정보몽땅": "seoulCleanup", "경기도청": "ggDistrict", "인천시 정비사업": "incheon-maintenance-monthly", "부산시 정비사업": "busan-maintenance-api", "서울시 정비사업 통계": "seoulStats"};

type ViewLike = {
  catalog?: {id: string; site?: string; name: string; region: string; type: string; stage: string}[];
  registry: Record<string, {uid: string; stage: string}>;
  hidden: string[];
  markers: {id: string; name: string; type: string; stage: string; latest: {id: string; issuer: string; date: string; title: string; url: string}; point: {lat: number; lng: number}}[];
};

export function applyOfficialToView<T extends ViewLike>(view: T): T {
  const closed = overrides.closed, stage = overrides.stage;
  const restage = <R extends {stage: string}>(id: string, row: R): R => (stage[id] ? {...row, stage: stage[id].stage} : row);
  const hidden = new Set(view.hidden || []);
  const registry: Record<string, {uid: string; stage: string}> = {...view.registry};
  for (const [key, row] of Object.entries(view.registry)) {
    if (closed[row.uid]) hidden.add(key);
    else registry[key] = restage(row.uid, row);
  }
  return {
    ...view,
    registry: registry as T["registry"],
    hidden: [...hidden],
    catalog: (view.catalog || []).filter((c) => !closed[c.id]).map((c) => restage(c.id, c)),
    markers: view.markers.filter((m) => !closed[m.id]).map((m) => restage(m.id, m)),
  };
}

export function applyOfficialToLedger(db: Ledger): Ledger {
  const projects: Record<string, LedgerProject> = {...db.projects};
  const resolve = (id: string) => db.redirects?.[id] || id;
  const report = (fix: Fix) => ({source: SOURCE_KEY[fix.source] || "national", name: fix.name, stage: fix.stage, date: fix.date || "", link: SOURCE_LINK[fix.source] || ""});
  for (const [raw, fix] of [...Object.entries(overrides.closed), ...Object.entries(overrides.stage)]) {
    const id = resolve(raw), p = projects[id];
    if (!p) continue;
    // 공식 단계를 원장 단계로 쓰고, 상세 시트가 근거로 보여 줄 공식 자료 행을 맨 앞에 둔다
    projects[id] = {...p, stage: fix.stage, stageDate: fix.date || undefined, reports: [report(fix), ...(p.reports || []).filter((r) => r.stage !== fix.stage || r.source !== report(fix).source)]};
  }
  return {...db, projects};
}
