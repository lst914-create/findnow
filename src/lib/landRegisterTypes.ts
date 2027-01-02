import { manwonText } from "@/lib/aptSummaryTypes";

/** 주소 하나로 모아 보는 공적장부. 브라우저에서도 쓰므로 서버 전용 모듈을 import하지 않는다. 모르는 값은 null로 두고 화면에서 숨긴다. */
export interface ParcelCandidate { pnu: string; jibun: string; road: string | null; name: string | null }

export interface BuildingInfo {
  name: string | null; dong: string | null; kind: string | null; purpose: string | null; detailPurpose: string | null;
  structure: string | null; roof: string | null; floorsUp: number | null; floorsDown: number | null; height: number | null;
  landArea: number | null; buildingArea: number | null; totalArea: number | null; coverage: number | null; floorRatio: number | null;
  households: number | null; units: number | null; parking: number | null; elevators: number | null;
  permitDate: string | null; startDate: string | null; approvalDate: string | null;
  quake: string | null; energy: string | null; extraLots: number | null;
}

export interface LandUse { name: string; relation: string; help: string | null }

export interface RegisterResult {
  pnu: string; address: string; road: string | null;
  /** 총괄표제부(여러 동) 또는 건물이 하나일 때의 표제부 */
  building: BuildingInfo | null;
  buildings: BuildingInfo[]; buildingCount: number;
  land: { category: string | null; area: number | null; owner: string | null; use: string | null; shape: string | null; slope: string | null; road: string | null } | null;
  zones: string[];
  uses: LandUse[];
  landPrices: { year: number; price: number }[];
  housePrices: { year: number; price: number }[];
  /** 공동주택 공시가격이 있는 곳인지 (있으면 호수로 조회할 수 있다) */
  hasUnitPrices: boolean;
  /** 잠시 조회하지 못한 장부 이름. '없음'과 구분해 알린다 */
  failed: string[];
  checkedAt: string;
}

export interface RegisterComplex { id: string; name: string; sale: string | null; jeonse: string | null }

export interface UnitResult {
  dong: string; ho: string; floor: string | null; exclusive: number | null; shared: number | null; /** 공시가격에 적힌 전용면적. 대장과 다른 집이 있다 */ priceArea: number | null; purpose: string | null;
  prices: { year: number; price: number; area: number | null }[];
  failed: string[];
}

export interface ParcelMap { width: number; height: number; parcels: { jibun: string; own: boolean; rings: [number, number][][] }[] }

export const areaM2 = (v: number) => `${v.toLocaleString("ko-KR", { maximumFractionDigits: 3 })}㎡`;
export const wonText = (won: number) => (won % 10000 === 0 ? manwonText(won / 10000) : `${won.toLocaleString("ko-KR")}원`);
/** 대장과 공시가격의 전용면적이 다르면 둘 다 알려야 한다 (옛 아파트는 대장 면적에 공유면적이 섞여 있다) */
export const otherArea = (u: UnitResult) => (u.priceArea && u.exclusive && Math.abs(u.priceArea - u.exclusive) > 0.1 ? u.priceArea : null);
export const floorsText = (b: BuildingInfo) => [b.floorsDown && `지하 ${b.floorsDown}층`, b.floorsUp && `지상 ${b.floorsUp}층`].filter(Boolean).join(" / ") || null;

export function buildingRows(b: BuildingInfo): [string, string][] {
  const rows: [string, string | null][] = [
    ["건물명", [...new Set([b.name, b.dong])].filter(Boolean).join(" ") || null],
    ["주용도", b.detailPurpose && b.detailPurpose !== b.purpose ? [b.purpose, b.detailPurpose].filter(Boolean).join(" · ") : b.purpose],
    ["구조", b.structure],
    ["층수", floorsText(b)],
    ["높이", b.height ? `${b.height}m` : null],
    ["사용승인일", b.approvalDate],
    ["대지면적", b.landArea ? areaM2(b.landArea) : null],
    ["건축면적", b.buildingArea ? areaM2(b.buildingArea) : null],
    ["연면적", b.totalArea ? areaM2(b.totalArea) : null],
    ["건폐율", b.coverage ? `${b.coverage}%` : null],
    ["용적률", b.floorRatio ? `${b.floorRatio}%` : null],
    ["세대·호수", [b.households && `${b.households.toLocaleString()}세대`, !b.households && b.units && `${b.units.toLocaleString()}호`].filter(Boolean).join(" · ") || null],
    ["주차", b.parking ? `${b.parking.toLocaleString()}대` : null],
    ["승강기", b.elevators ? `${b.elevators}대` : null],
    ["내진설계", b.quake],
    ["에너지등급", b.energy],
    ["외필지", b.extraLots ? `${b.extraLots}필지 (이 지번 말고도 딸린 땅이 있습니다)` : null],
  ];
  return rows.filter((r): r is [string, string] => !!r[1]);
}

/** 중개대상물 확인·설명서에 옮겨 적기 좋은 순서의 글. 조회되지 않은 항목은 적지 않는다. */
export function registerText(r: RegisterResult, unit: UnitResult | null): string {
  const out: string[] = ["[소재지]", r.address];
  if (r.road) out.push(r.road);
  if (unit) out.push([unit.dong, unit.ho].filter(Boolean).join(" ") + (unit.floor ? ` (${unit.floor})` : ""));
  if (r.land) {
    const l = [["지목", r.land.category], ["면적", r.land.area && areaM2(r.land.area)], ["이용상황", r.land.use]].filter((x) => x[1]);
    if (l.length) out.push("", "[토지]", ...l.map(([k, v]) => `${k}: ${v}`));
  }
  if (r.building) out.push("", "[건축물]", ...buildingRows(r.building).map(([k, v]) => `${k}: ${v}`));
  if (unit?.exclusive) out.push(`전용면적: ${areaM2(unit.exclusive)}`);
  if (unit && otherArea(unit)) out.push(`공시가격 기준 전용면적: ${areaM2(otherArea(unit)!)} (대장과 다르니 원본 확인)`);
  if (unit?.shared) out.push(`공용면적: ${areaM2(unit.shared)}`);
  if (r.zones.length || r.uses.length) {
    out.push("", "[토지이용계획]");
    if (r.zones.length) out.push(`용도지역: ${r.zones.join(", ")}`);
    for (const rel of ["포함", "저촉", "접함"]) {
      const names = r.uses.filter((u) => u.relation === rel && !r.zones.includes(u.name)).map((u) => u.name);
      if (names.length) out.push(`${rel}: ${names.join(", ")}`);
    }
  }
  const price: string[] = [];
  if (r.landPrices[0]) price.push(`개별공시지가: ${r.landPrices[0].price.toLocaleString()}원/㎡ (${r.landPrices[0].year}년)`);
  if (unit?.prices[0]) price.push(`공동주택 공시가격: ${wonText(unit.prices[0].price)} (${unit.prices[0].year}년)`);
  else if (r.housePrices[0]) price.push(`개별주택 공시가격: ${wonText(r.housePrices[0].price)} (${r.housePrices[0].year}년)`);
  if (price.length) out.push("", "[공시가격]", ...price);
  out.push("", `조회일 ${r.checkedAt} · 참고용(법적 효력 없음) · 계약 전 원본 대장과 등기부등본을 확인하세요.`);
  return out.join("\n");
}
