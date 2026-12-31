// 정비구역 실거래: 구역과 같은 법정동(아파트 재건축은 그 단지)의 국토교통부 신고 매매를 고르고 집계한다.
// 상세 화면(/api/redevelopment/real-trade)과 매일 돌리는 집계(scripts/zone-market.ts)가 같은 기준을 쓴다.
import type { RealTradeRecord } from "./publicRedevelopmentApi";
import type { ZoneMarket } from "./redevelopment";

/** 아파트 재건축으로 볼 만한 구역 이름 */
const APT_ZONE_HINT = /아파트|주공|단지|맨션|시범|은마|미도|현대|삼익|우방|한양|특별계획/;
/** 단지명 비교에서 빼는 말 (사업 유형·완공 후 브랜드 이름 등) */
const NAME_STOPWORDS = /^(재건축|재개발|구역|특별계획구역|특별계획|신속통합기획|일대|일원|정비|정비구역|사업|아파트|단지|주구|디에이치|클래스트|래미안|자이|힐스테이트|푸르지오|아이파크|더샵|롯데캐슬|써밋|르엘|오티에르|드파인|아크로|프레스티지|그란츠|공공재개발|모아타운)$/;
export const PYEONG_M2 = 3.30578;

/** "현대8차(성수현대)" → "현대8", "주공아파트 5단지" → "주공5" */
function normalizeAptName(name: string): string {
  return name.replace(/\([^)]*\)/g, "").replace(/아파트|단지|맨션|\s+/g, "").replace(/(\d+)차/g, "$1");
}

/** 구역 이름에서 단지명 후보를 뽑는다. 예: "대치미도 재건축" → ["미도"], "잠실주공5단지" → ["주공5"] */
function zoneAptTokens(zoneName: string, dong: string): string[] {
  const dongBase = dong.replace(/동\d*가?$|읍$|면$|리$/, "");
  const tokens = new Set<string>();
  for (const raw of zoneName.replace(/[()·,~]/g, " ").split(/\s+/).filter(Boolean)) {
    let word = raw.replace(/[^가-힣\d]/g, "");
    if (!word || /^\d/.test(word) || NAME_STOPWORDS.test(word) || /구역|지구|블록/.test(word)) continue;
    if (dongBase && word.startsWith(dongBase) && word.length > dongBase.length) word = word.slice(dongBase.length);
    const token = normalizeAptName(word);
    // 동 이름 자체('대치', '여의도')는 단지명이 아니다
    if (token === dongBase || NAME_STOPWORDS.test(token)) continue;
    if ((token.match(/[가-힣]/g) || []).length >= 2) tokens.add(token);
  }
  return [...tokens];
}

const jibunMain = (jibun: string) => jibun.replace(/^산\s*/, "").split("-")[0];

/** 구역 지번과 같은 거래인지: 구역 지번에 부번이 있으면 완전히 같아야 하고, 없으면 본번이 같으면 된다 */
function sameJibun(tradeJibun: string | undefined, zoneJibun: string): boolean {
  if (!tradeJibun || !zoneJibun) return false;
  const t = tradeJibun.trim();
  return zoneJibun.includes("-") ? t === zoneJibun : jibunMain(t) === zoneJibun;
}

export type ZoneTrade = RealTradeRecord & { isZoneJibun: boolean };
export type TradeSource = {
  fetchAptTradeData(lawdCode: string, months: number): Promise<RealTradeRecord[]>;
  fetchVillaTradeData(lawdCode: string, months: number): Promise<RealTradeRecord[]>;
  fetchSingleHouseTradeData(lawdCode: string, months: number): Promise<RealTradeRecord[]>;
};

/** 구역에 해당하는 신고 거래. 최신순. 같은 동 거래가 없으면 빈 목록이다 (시군구 전체로 넘어가지 않는다). */
export async function selectZoneTrades(api: TradeSource, q: {
  zoneName: string; zoneType: string; lawdCode: string; dong: string; jibun: string; address?: string; houseType?: string; months: number;
}): Promise<{ mode: ZoneMarket["mode"]; trades: ZoneTrade[] }> {
  const houseType = q.houseType || "all";
  const newest = (a: RealTradeRecord, b: RealTradeRecord) => b.date.localeCompare(a.date);
  // 읍·면은 거래에 '와부읍 덕소리'처럼 적힌다. 구역 주소에 리가 있으면 그 리의 거래만 본다.
  const ri = /[읍면]$/.test(q.dong) ? q.address?.match(new RegExp(`${q.dong}\\s*([가-힣]+리)`))?.[1] : undefined;
  const inDong = (t: RealTradeRecord) => {
    const name = t.dongName?.trim() || "";
    return name === (ri ? `${q.dong} ${ri}` : q.dong) || (!ri && name.startsWith(`${q.dong} `));
  };

  // 1) 아파트 재건축 구역: 그 단지의 아파트 매매만
  if (houseType === "아파트" || (houseType === "all" && (/재건축|신속통합기획/.test(q.zoneType) || APT_ZONE_HINT.test(q.zoneName)))) {
    const tokens = zoneAptTokens(q.zoneName, q.dong);
    const byName = (t: RealTradeRecord) => {
      if (!t.aptName || !tokens.length) return false;
      const name = normalizeAptName(t.aptName);
      // '현대1'이 '현대10'에, '현대'가 '신현대'에 붙지 않도록 앞뒤를 본다
      return tokens.some((token) => new RegExp(`(^|[^신])${token}${/\d$/.test(token) ? "(?!\\d)" : ""}`).test(name));
    };
    const trades = (await api.fetchAptTradeData(q.lawdCode, q.months)).filter((t) => inDong(t) && (sameJibun(t.jibun, q.jibun) || byName(t)));
    if (trades.length || houseType === "아파트" || APT_ZONE_HINT.test(q.zoneName)) {
      return { mode: "apartment", trades: trades.map((t) => ({ ...t, isZoneJibun: true })).sort(newest) };
    }
    // 아파트 단지를 못 찾은 '재건축'(단독주택 재건축 등)은 아래 빌라·단독 거래로 본다.
  }

  // 2) 재개발(빌라·단독) 구역: 같은 동의 연립·다세대·단독·다가구
  const [villa, single] = await Promise.all([
    houseType === "단독" ? [] : api.fetchVillaTradeData(q.lawdCode, q.months),
    houseType === "다세대" ? [] : api.fetchSingleHouseTradeData(q.lawdCode, q.months),
  ]);
  return { mode: "house", trades: [...villa, ...single].filter(inDong).map((t) => ({ ...t, isZoneJibun: sameJibun(t.jibun, q.jibun) })).sort(newest) };
}

const quantile = (sorted: number[], p: number) => {
  const at = (sorted.length - 1) * p, low = Math.floor(at);
  return Math.round(sorted[low] + ((sorted[low + 1] ?? sorted[low]) - sorted[low]) * (at - low));
};

/** 대지 평당가(만원/평). 신고된 대지면적이 없으면 null: 전용면적으로 어림하지 않는다. */
export const landPricePerPyeong = (t: Pick<RealTradeRecord, "tradePriceManwon" | "landAreaM2">) =>
  t.landAreaM2 && t.landAreaM2 > 0 ? Math.round(t.tradePriceManwon / (t.landAreaM2 / PYEONG_M2)) : null;

/** 거래 3건 미만이면 시세로 부르기 어려워 집계하지 않는다. */
export function summarizeZoneTrades(mode: ZoneMarket["mode"], dong: string, trades: RealTradeRecord[], asOf: string): ZoneMarket | null {
  const valid = trades.filter((t) => !t.isCanceled && t.tradePriceManwon > 0);
  if (valid.length < 3) return null;
  const prices = valid.map((t) => t.tradePriceManwon).sort((a, b) => a - b);
  const land = valid.map(landPricePerPyeong).filter((v): v is number => v !== null).sort((a, b) => a - b);
  const last = valid.reduce((a, b) => (b.date > a.date ? b : a));
  return {
    mode, dong, count: valid.length, low: quantile(prices, 0.25), median: quantile(prices, 0.5), high: quantile(prices, 0.75),
    latest: { date: last.date, price: last.tradePriceManwon, type: last.houseType },
    landPerPyeong: land.length >= 3 ? quantile(land, 0.5) : null, landCount: land.length, asOf,
  };
}
