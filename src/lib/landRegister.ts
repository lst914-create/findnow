import "server-only";
import { unstable_cache } from "next/cache";
import { APARTMENTS_DATA } from "@/lib/apartments";
import { getAptSummary } from "@/lib/aptSummary";
import { manwonText } from "@/lib/aptSummaryTypes";
import type { BuildingInfo, LandUse, ParcelCandidate, ParcelMap, RegisterResult, UnitResult } from "@/lib/landRegisterTypes";
import { landUseHelp } from "@/lib/landUseHelp";

type Row = Record<string, unknown>;
const BUILDING = "https://apis.data.go.kr/1613000/BldRgstHubService/";
const LAND = "https://api.vworld.kr/ned/data/";
const str = (v: unknown) => String(v ?? "").trim() || null;
const num = (v: unknown) => { const n = Number(String(v ?? "").replaceAll(",", "")); return Number.isFinite(n) && n > 0 ? n : null; };
const day = (v: unknown) => { const s = String(v ?? "").trim(); return /^\d{8}$/.test(s) ? `${s.slice(0, 4)}.${s.slice(4, 6)}.${s.slice(6)}` : null; };
const list = (v: unknown): Row[] => (v ? ([] as Row[]).concat(v as Row) : []);
const today = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);

export const isPnu = (v: unknown): v is string => typeof v === "string" && /^\d{10}[12]\d{8}$/.test(v);

/** 단지 상세와 매물 등록이 함께 쓰는 대장 조회 주소 */
export function addressOfApt(id: string): string | null {
  const a = APARTMENTS_DATA.find((x) => x.id === id);
  return a?.jibun_address || a?.road_address || (a?.jibun ? `${a.region} ${a.district} ${a.jibun}` : null);
}

/** 오류 문구에 인증키가 든 주소가 섞이지 않도록 이름만 남긴다. 잠깐 끊기는 일이 있어 한 번 더 시도한다. */
async function getJson(name: string, url: string, init?: RequestInit): Promise<Record<string, unknown>> {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(8000) });
      if (!res.ok) throw new Error(String(res.status));
      return await res.json();
    } catch {
      if (attempt) throw new Error(`${name} 조회 실패`);
    }
  }
}

async function building(op: string, pnu: string, extra: Record<string, string> = {}, maxPages = 1): Promise<{ rows: Row[]; total: number }> {
  let key = process.env.DATA_GO_KR_API_KEY?.trim();
  if (!key) throw new Error("건축물대장 설정 없음");
  try { key = decodeURIComponent(key); } catch { /* 이미 풀린 키 */ }
  const rows: Row[] = [];
  let total = 0;
  for (let page = 1; page <= maxPages; page++) {
    const q = new URLSearchParams({ serviceKey: key, sigunguCd: pnu.slice(0, 5), bjdongCd: pnu.slice(5, 10), platGbCd: pnu[10] === "2" ? "1" : "0", bun: pnu.slice(11, 15), ji: pnu.slice(15), numOfRows: "100", pageNo: String(page), _type: "json", ...extra });
    const { response } = await getJson("건축물대장", `${BUILDING}${op}?${q}`) as { response?: { header?: Row; body?: { totalCount?: unknown; items?: { item?: unknown } | string } } };
    if (response?.header?.resultCode !== "00") throw new Error("건축물대장 응답 오류");
    const items = response.body?.items;
    rows.push(...list(typeof items === "object" ? items?.item : null));
    total = Number(response.body?.totalCount) || 0;
    if (rows.length >= total) break;
  }
  return { rows, total };
}

async function land(op: string, root: string, field: string, pnu: string, extra: Record<string, string> = {}): Promise<Row[]> {
  const key = process.env.VWORLD_API_KEY;
  if (!key) throw new Error("토지 정보 설정 없음");
  const domain = new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://findnow.co.kr").hostname;
  const q = new URLSearchParams({ key, domain, pnu, format: "json", numOfRows: "1000", pageNo: "1", ...extra });
  const json = await getJson("토지 정보", `${LAND}${op}?${q}`);
  const body = json[root] as Row | undefined;
  if (body) {
    if (str(body.error)) throw new Error("토지 정보 응답 오류");
    return list(body[field]);
  }
  // 자료가 없으면 response.totalCount "0"으로 온다. 그 밖의 모양은 오류로 본다
  const empty = json.response as Row | undefined;
  if (String(empty?.totalCount) === "0" && !str(empty?.resultCode)) return [];
  throw new Error("토지 정보 응답 오류");
}

function toBuilding(r: Row): BuildingInfo {
  const parkingParts = ["indrMechUtcnt", "oudrMechUtcnt", "indrAutoUtcnt", "oudrAutoUtcnt"].reduce((s, k) => s + (num(r[k]) || 0), 0);
  const quake = String(r.rserthqkDsgnApplyYn ?? "").trim();
  return {
    name: str(r.bldNm), dong: str(r.dongNm), kind: str(r.regstrKindCdNm), purpose: str(r.mainPurpsCdNm), detailPurpose: str(r.etcPurps),
    structure: str(r.strctCdNm), roof: str(r.roofCdNm), floorsUp: num(r.grndFlrCnt), floorsDown: num(r.ugrndFlrCnt), height: num(r.heit),
    landArea: num(r.platArea), buildingArea: num(r.archArea), totalArea: num(r.totArea), coverage: num(r.bcRat), floorRatio: num(r.vlRat),
    households: num(r.hhldCnt), units: num(r.hoCnt), parking: num(r.totPkngCnt) || parkingParts || null,
    elevators: (num(r.rideUseElvtCnt) || 0) + (num(r.emgenUseElvtCnt) || 0) || null,
    permitDate: day(r.pmsDay), startDate: day(r.stcnsDay), approvalDate: day(r.useAprDay),
    quake: quake === "1" ? ["적용", str(r.rserthqkAblty)].filter(Boolean).join(" · ") : null,
    energy: str(r.engrGrade), extraLots: num(r.bylotCnt),
  };
}

/** 같은 해가 여러 번 오면 가장 나중에 고쳐진 값을 쓴다. 최근 해부터 */
function byYear(rows: Row[], priceKey: string) {
  const best = new Map<number, { at: string; price: number }>();
  for (const r of rows) {
    const year = num(r.stdrYear), price = num(r[priceKey]), at = String(r.lastUpdtDt || "");
    if (year && price && (!best.has(year) || at >= best.get(year)!.at)) best.set(year, { at, price });
  }
  return [...best].map(([year, v]) => ({ year, price: v.price })).sort((a, b) => b.year - a.year);
}

class PartialRegister extends Error {
  constructor(readonly result: RegisterResult) { super("일부 장부를 읽지 못했습니다"); }
}

const loadRegister = unstable_cache(async (pnu: string): Promise<RegisterResult> => {
  const failed: string[] = [];
  const safe = async <T,>(name: string, job: Promise<T>, empty: T) => { try { return await job; } catch { failed.push(name); return empty; } };
  const none = { rows: [] as Row[], total: 0 };
  const [recap, titles, owners, traits, uses, landPrice, house, unit] = await Promise.all([
    safe("건축물대장", building("getBrRecapTitleInfo", pnu), none),
    safe("건축물대장", building("getBrTitleInfo", pnu, {}, 5), none),
    safe("토지대장", land("ladfrlList", "ladfrlVOList", "ladfrlVOList", pnu), []),
    safe("토지 특성", land("getLandCharacteristics", "landCharacteristicss", "field", pnu), []),
    safe("토지이용계획", land("getLandUseAttr", "landUses", "field", pnu), []),
    safe("개별공시지가", land("getIndvdLandPriceAttr", "indvdLandPrices", "field", pnu), []),
    safe("주택 공시가격", land("getIndvdHousingPriceAttr", "indvdHousingPrices", "field", pnu), []),
    safe("주택 공시가격", land("getApartHousingPriceAttr", "apartHousingPrices", "field", pnu, { numOfRows: "1" }), []),
  ]);

  const main = titles.rows.filter((r) => String(r.mainAtchGbCd) !== "1");
  const buildings = main.map(toBuilding).sort((a, b) => (a.dong || "").localeCompare(b.dong || "", "ko", { numeric: true }));
  const head = recap.rows[0] ? toBuilding(recap.rows[0]) : buildings.length === 1 ? buildings[0] : null;
  const owner = owners[0];
  const trait = [...traits].sort((a, b) => `${b.stdrYear}${b.lastUpdtDt}`.localeCompare(`${a.stdrYear}${a.lastUpdtDt}`))[0];
  const zones = [trait?.prposArea1Nm, trait?.prposArea2Nm].map(str).filter((z): z is string => !!z && z !== "지정되지않음" && z !== "용도미지정");
  const seen = new Set<string>();
  const order = ["포함", "저촉", "접함"];
  const landUses: LandUse[] = uses.flatMap((u) => {
    const name = str(u.prposAreaDstrcCodeNm)?.replaceAll("교통기타용도지역지구미분류", "") || null, relation = str(u.cnflcAtNm) || "포함";
    if (!name || seen.has(name + relation)) return [];
    seen.add(name + relation);
    return [{ name, relation, help: landUseHelp(name) }];
  }).sort((a, b) => order.indexOf(a.relation) - order.indexOf(b.relation) || Number(!a.help) - Number(!b.help));

  const any = owner || trait || uses[0] || landPrice[0];
  const jibun = `${pnu[10] === "2" ? "산" : ""}${jibunOf(pnu)}`;
  const plat = str((recap.rows[0] || main[0])?.platPlc)?.replace(/번지$/, "");
  const result: RegisterResult = {
    pnu, address: any?.ldCodeNm ? `${any.ldCodeNm} ${jibun}` : plat || jibun, road: str((recap.rows[0] || main[0])?.newPlatPlc),
    building: head, buildings: buildings.length > 1 ? buildings : [], buildingCount: main.length,
    land: owner || trait ? {
      category: str(owner?.lndcgrCodeNm) || str(trait?.lndcgrCodeNm), area: num(owner?.lndpclAr) || num(trait?.lndpclAr),
      owner: owner ? [str(owner.posesnSeCodeNm), num(owner.cnrsPsnCo) && `공유 ${num(owner.cnrsPsnCo)}명`].filter(Boolean).join(" · ") || null : null,
      use: str(trait?.ladUseSittnNm), shape: str(trait?.tpgrphFrmCodeNm), slope: str(trait?.tpgrphHgCodeNm), road: str(trait?.roadSideCodeNm),
    } : null,
    zones: [...new Set(zones)], uses: landUses,
    landPrices: byYear(landPrice, "pblntfPclnd").slice(0, 5), housePrices: byYear(house, "housePc").slice(0, 5),
    hasUnitPrices: unit.length > 0, failed: [...new Set(failed)], complex: null, checkedAt: today(),
  };
  // 못 읽은 장부가 있는 결과는 저장하지 않는다 (잠깐의 장애가 하루 동안 굳지 않게)
  if (failed.length) throw new PartialRegister(result);
  return result;
}, ["land-register-v1"], { revalidate: 86400 });

const jibunOf = (pnu: string) => `${Number(pnu.slice(11, 15))}${Number(pnu.slice(15)) ? `-${Number(pnu.slice(15))}` : ""}`;

/** 같은 시군구·동·지번의 우리 단지를 찾아 최근 실거래를 함께 보여 준다 */
async function complexAt(pnu: string, address: string): Promise<RegisterResult["complex"]> {
  if (pnu[10] === "2") return null;
  const jibun = jibunOf(pnu), sgg = pnu.slice(0, 5);
  const apt = APARTMENTS_DATA.find((a) => (a.jibun || a.jibun_address?.trim().split(" ").at(-1)) === jibun
    && String(a.bjd_code || a.sgg_cd || "").slice(0, 5) === sgg && !!a.district && address.endsWith(` ${a.district} ${jibun}`));
  if (!apt) return null;
  const s = await getAptSummary(apt.id).catch(() => null);
  const text = (d?: { amount: number; areaSqm: number; date: string }) => (d ? `${manwonText(d.amount)} (전용 ${Number(d.areaSqm.toFixed(1))}㎡, ${d.date.replaceAll("-", ".")})` : null);
  return { id: apt.id, name: apt.name, sale: text(s?.sales[0]), jeonse: text(s?.jeonse[0]) };
}

export async function getRegister(pnu: string): Promise<RegisterResult> {
  let result: RegisterResult;
  try {
    result = await loadRegister(pnu);
  } catch (e) {
    if (!(e instanceof PartialRegister)) throw e;
    result = e.result;
  }
  return { ...result, complex: await complexAt(pnu, result.address) };
}

const unitKey = (v: unknown) => String(v ?? "").replace(/\s/g, "").replace(/^제/, "").replace(/(동|호)$/, "").toUpperCase();

/** 한 세대의 전용면적과 공시가격. quick이면 느린 건축물대장을 건너뛰고 공시가격 자료만 본다. 동이 여러 개인데 하나로 정해지지 않으면 값을 내지 않는다. */
export async function getUnit(pnu: string, dong: string, ho: string, quick = false): Promise<UnitResult> {
  const failed: string[] = [];
  const num0 = unitKey(ho);
  const find = async () => {
    const found = await Promise.all([num0, `${num0}호`].map((hoNm) => building("getBrExposPubuseAreaInfo", pnu, { hoNm, ...(dong && { dongNm: dong }) }, 3)));
    const hits = found.map(({ rows }) => rows.filter((r) => unitKey(r.hoNm) === num0 && unitKey(r.dongNm) === unitKey(dong)));
    return hits.find((h) => h.length) || [];
  };
  const [areas, priceRows] = await Promise.all([
    quick ? [] as Row[] : find().catch(() => { failed.push("건축물대장"); return [] as Row[]; }),
    land("getApartHousingPriceAttr", "apartHousingPrices", "field", pnu, { hoNm: num0 }).catch(() => { failed.push("공동주택 공시가격"); return [] as Row[]; }),
  ]);
  const own = areas.filter((r) => String(r.exposPubuseGbCd) === "1" || str(r.exposPubuseGbCdNm) === "전유");
  const shared = areas.filter((r) => !own.includes(r));
  const sum = (rows: Row[]) => { const s = rows.reduce((t, r) => t + (num(r.area) || 0), 0); return s ? Number(s.toFixed(3)) : null; };
  const named = priceRows.filter((r) => unitKey(r.hoNm) === num0);
  const sameDong = named.filter((r) => unitKey(r.dongNm) === unitKey(dong));
  const dongs = new Set(named.map((r) => unitKey(r.dongNm)));
  const match = sameDong.length ? sameDong : dongs.size === 1 && (!dong || !named[0]?.dongNm) ? named : [];
  const last = [...match].sort((a, b) => String(b.stdrYear).localeCompare(String(a.stdrYear)))[0];
  const area = num(last?.prvuseAr), floor = num(last?.floorNm);
  return {
    dong, ho: `${num0}호`, floor: str(own[0]?.flrNoNm) || (floor ? `${floor}층` : null), exclusive: sum(own) || area, shared: sum(shared), priceArea: area, purpose: str(own[0]?.etcPurps) || str(own[0]?.mainPurpsCdNm),
    prices: byYear(match, "pblntfPc").slice(0, 5).map((p) => ({ ...p, area })), failed,
  };
}

type Ring = [number, number][];
/** 지적도: 이 필지와 둘레 필지의 경계를 미터 단위 좌표로 준다 */
export const getParcelMap = unstable_cache(async (pnu: string): Promise<ParcelMap | null> => {
  const ask = async (extra: Record<string, string>) => {
    const q = new URLSearchParams({ service: "data", request: "GetFeature", data: "LP_PA_CBND_BUBUN", key: process.env.VWORLD_API_KEY || "", domain: new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://findnow.co.kr").hostname, format: "json", geometry: "true", crs: "EPSG:4326", ...extra });
    const { response } = await getJson("지적도", `https://api.vworld.kr/req/data?${q}`) as { response?: { status?: string; result?: { featureCollection?: { features?: { properties: Row; geometry: { type: string; coordinates: unknown } }[] } } } };
    if (response?.status === "NOT_FOUND") return [];
    if (response?.status !== "OK") throw new Error("지적도 응답 오류");
    return (response.result?.featureCollection?.features || []).map((f) => ({
      pnu: String(f.properties.pnu), jibun: String(f.properties.jibun || ""),
      rings: (f.geometry.type === "MultiPolygon" ? (f.geometry.coordinates as Ring[][]).flat() : f.geometry.coordinates as Ring[]),
    }));
  };
  const [own] = await ask({ attrFilter: `pnu:=:${pnu}` });
  if (!own) return null;
  const pts = own.rings.flat(), xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const kx = 111320 * Math.cos(((y0 + y1) / 2) * Math.PI / 180), ky = 110940;
  const pad = Math.max(12, Math.max((x1 - x0) * kx, (y1 - y0) * ky) * 0.35);
  const box = [x0 - pad / kx, y0 - pad / ky, x1 + pad / kx, y1 + pad / ky];
  const near = await ask({ geomFilter: `BOX(${box.join(",")})`, size: "200" }).catch(() => []);
  const flat = (rings: Ring[]) => rings.map((ring) => ring.map(([x, y]) => [Math.round((x - box[0]) * kx * 10) / 10, Math.round((box[3] - y) * ky * 10) / 10] as [number, number]));
  return { width: Math.round((box[2] - box[0]) * kx), height: Math.round((box[3] - box[1]) * ky), parcels: [...near.filter((f) => f.pnu !== pnu), own].map((f) => ({ jibun: f.jibun, own: f.pnu === pnu, rings: flat(f.rings) })) };
}, ["land-register-map-v1"], { revalidate: 86400 * 7 });

/**
 * 지번·도로명 주소, 안 되면 건물 이름으로 찾는다.
 * exact가 아니면 비슷한 주소일 뿐이므로 화면이 자동으로 열지 않고 고르게 한다.
 */
export async function findParcels(query: string): Promise<{ parcels: ParcelCandidate[]; exact: boolean }> {
  const key = process.env.KAKAO_REST_API_KEY?.trim();
  if (!key) throw new Error("주소 검색 설정 없음");
  const ask = async (kind: string, q: string, extra: Record<string, string>) => list((await getJson("주소 검색", `https://dapi.kakao.com/v2/local/search/${kind}.json?${new URLSearchParams({ query: q, ...extra })}`, { headers: { Authorization: `KakaoAK ${key}` } })).documents);
  const out = new Map<string, ParcelCandidate>();
  const add = (docs: Row[], name: string | null) => {
    for (const d of docs) {
      const a = d.address as Row | null, road = d.road_address as Row | null;
      if (!a?.b_code || !num(a.main_address_no)) continue;
      const pnu = `${a.b_code}${a.mountain_yn === "Y" ? 2 : 1}${String(a.main_address_no).padStart(4, "0")}${String(a.sub_address_no || "0").padStart(4, "0")}`;
      if (isPnu(pnu) && !out.has(pnu)) out.set(pnu, { pnu, jibun: String(a.address_name), road: str(road?.address_name), name: name || str(road?.building_name) });
    }
  };
  const done = (exact: boolean) => ({ parcels: [...out.values()], exact });
  add(await ask("address", query, { size: "10", analyze_type: "exact" }), null);
  if (out.size) return done(true);

  // 산 번지처럼 카카오에 없는 지번은 국토정보로 한 번 더 찾는다
  const lot = query.match(/(산)?\s*(\d{1,4})(?:-(\d{1,4}))?(?:번지)?$/);
  const isLot = !!lot && /([동리가]|[로길])\s*(산\s*)?\d+(-\d+)?(번지)?$/.test(query);
  if (lot && isLot && process.env.VWORLD_API_KEY) {
    const q = new URLSearchParams({ service: "address", request: "getcoord", type: "parcel", address: query, key: process.env.VWORLD_API_KEY, domain: new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://findnow.co.kr").hostname });
    const { response } = await getJson("주소 검색", `https://api.vworld.kr/req/address?${q}`).catch(() => ({ response: null })) as { response?: { status?: string; refined?: { text?: string; structure?: { level4LC?: string } } } | null };
    const text = response?.refined?.text || "", tail = `${lot[1] ? "산" : ""}${lot[2]}${lot[3] ? `-${lot[3]}` : ""}`;
    const pnu = `${String(response?.refined?.structure?.level4LC || "").slice(0, 10)}${lot[1] ? 2 : 1}${lot[2].padStart(4, "0")}${(lot[3] || "0").padStart(4, "0")}`;
    if (response?.status === "OK" && isPnu(pnu) && text.replace(/\s/g, "").endsWith(tail)) {
      out.set(pnu, { pnu, jibun: text, road: null, name: null });
      return done(true);
    }
  }

  // 번지까지 적은 주소가 없으면 상호 검색은 엉뚱한 가게를 찾으므로 하지 않는다
  if (isLot) return done(false);
  const places = (await ask("keyword", query, { size: "5" })).filter((p) => str(p.address_name));
  const found = await Promise.all(places.map((p) => ask("address", String(p.address_name), { size: "1" }).catch(() => [])));
  places.forEach((p, i) => add(found[i], str(p.place_name)));
  return done(false);
}
