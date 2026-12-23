/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * 실거래 순위 (실거래가 TOP30 · 신고가 · 거래량 · 최고가 TOP10).
 *
 * 매일 지도 마커 인덱스를 만들 때(scripts/build-r2-marker-index.ts) 단지별 거래를 이미 읽으므로,
 * 그 김에 순위 재료를 모아 R2 한 파일(RANKINGS_KEY)로 저장한다. 사이트는 이 파일만 읽어 보여주므로
 * 방문자가 늘어도 서버 계산이 늘지 않는다.
 */
export const RANKINGS_KEY = "transactions/rankings/v1/latest.json.gz";
/** 1 = 전일(어제 계약), 7·30·90 = 오늘까지 최근 N일 */
export const RANKING_PERIODS = [1, 7, 30, 90] as const;
export type RankingPeriod = `${(typeof RANKING_PERIODS)[number]}d`;
export const RANKING_SCOPES = ["전국", "서울", "경기", "인천", "부산", "대구", "광주", "대전", "울산", "세종", "강원", "충북", "충남", "전북", "전남", "경북", "경남", "제주"] as const;

export type RankedTrade = {
  id: string;
  name: string;
  region: string;      // 시·군·구 (예: 서울 강남구)
  district: string;    // 법정동
  areaSqm: number;
  floor: number | null;
  price: number;       // 만원
  dealDate: string;
  /** 신고가: 같은 평형의 이전 최고가와 그 날짜 */
  prevHigh?: number;
  prevHighDate?: string;
};

export type RankedVolume = {
  id: string;
  name: string;
  region: string;
  district: string;
  count: number;
  latestPrice: number;
  latestAreaSqm: number;
  latestDate: string;
  households: number | null;
};

export type RankingScope = {
  tradeCount: number;   // 기간 내 매매 건수
  newHighCount: number; // 기간 내 신고가 건수
  newHighs: RankedTrade[];
  volume: RankedVolume[];
  priciest: RankedTrade[];
  /** 실거래가: 기간 안의 매매 거래를 가격 높은 순으로 (한 단지 여러 건 허용, TRADES_TOP건). 예전 파일에는 없다. */
  trades?: RankedTrade[];
};

export type TradeRankings = {
  version: 1;
  generatedAt: string;
  /** 기간의 끝(오늘, KST)과 데이터에 있는 가장 최근 계약일 */
  today: string;
  latestDealDate: string;
  /**
   * '전일'(1d)의 기준.
   * - reported: 오늘 갱신에서 새로 들어온(국토부에 어제까지 새로 공개된) 매매 신고. 계약일은 최근 60일 안.
   * - contract: 어제 계약된 매매 (신고 시점 기록이 쌓이기 전의 예전 방식)
   */
  oneDayBasis?: "reported" | "contract";
  /** 신고 기준일 때, 새 신고를 수집한 날짜. 수집이 하루 쉬면 오늘보다 이전일 수 있다. */
  reportedDay?: string;
  /** 키: "전국", 시·도("서울"), 시·군·구("서울 강남구") */
  periods: Record<RankingPeriod, Record<string, RankingScope>>;
};

/** 한 지역만 잘라 보내는 API 응답 */
export type RankingSlice = {
  generatedAt: string;
  today: string;
  latestDealDate: string;
  oneDayBasis?: "reported" | "contract";
  /** 신고 기준일 때, 새 신고를 수집한 날짜. 수집이 하루 쉬면 오늘보다 이전일 수 있다. */
  reportedDay?: string;
  scope: string;
  /** 순위가 있는 모든 지역 키 (드롭다운용) */
  scopes: string[];
  periods: Record<RankingPeriod, RankingScope | null>;
};

/** "서울 강남구" → "서울 강남구", "세종특별자치시" → null (시·군·구 없음) */
export function districtScopeOf(region: string): string | null {
  const sido = scopeOf(region);
  const rest = String(region || "").split(" ").slice(1).join(" ").trim();
  return sido && rest ? normalizeDistrictScope(`${sido} ${rest}`) : null;
}

/** 같은 구가 "고양시 덕양구"·"고양덕양구"로 섞여 있어 붙여 쓴 쪽("경기 고양덕양구")으로 맞춘다 */
export function normalizeDistrictScope(scope: string): string {
  return scope.replace(/^(\S+) (\S+?)시 (\S+구)$/, "$1 $2$3");
}

/** 서로 겹치지 않는 지역 두 곳의 순위를 합친다 (각 TOP10의 합에서 다시 TOP10) */
export function mergeRankingScopes(a: RankingScope, b: RankingScope): RankingScope {
  return {
    tradeCount: a.tradeCount + b.tradeCount,
    newHighCount: a.newHighCount + b.newHighCount,
    newHighs: [...a.newHighs, ...b.newHighs].sort(byNewHigh).slice(0, TOP),
    volume: [...a.volume, ...b.volume].sort(byVolume).slice(0, TOP),
    priciest: [...a.priciest, ...b.priciest].sort(byNewHigh).slice(0, TOP),
    ...(a.trades || b.trades ? { trades: [...(a.trades || []), ...(b.trades || [])].sort(byNewHigh).slice(0, TRADES_TOP) } : {}),
  };
}

const TOP = 10;
export const TRADES_TOP = 30;
export const BULK_SAME_DAY = 10;
/** 수집이 며칠 쉬어도 '전일'이 비지 않도록 거슬러 볼 날수 */
const REPORT_LOOKBACK_DAYS = 5;
const kstToday = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
const daysBefore = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) - days * 86400_000).toISOString().slice(0, 10);

export function scopeOf(region: string): (typeof RANKING_SCOPES)[number] | null {
  const head = String(region || "").split(" ")[0].replace("특별자치시", "").replace("특별자치도", "");
  return (RANKING_SCOPES as readonly string[]).includes(head) && head !== "전국" ? head as (typeof RANKING_SCOPES)[number] : null;
}

type Bucket = { tradeCount: number; newHighCount: number; newHighs: RankedTrade[]; volume: RankedVolume[]; priciest: RankedTrade[]; trades: RankedTrade[] };
const emptyBucket = (): Bucket => ({ tradeCount: 0, newHighCount: 0, newHighs: [], volume: [], priciest: [], trades: [] });

/** 상위 N개만 유지하며 넣는다 (전국 수만 건을 다 쌓지 않도록). */
function pushTop<T>(list: T[], item: T, better: (a: T, b: T) => number, keep = TOP) {
  if (list.length >= keep * 3) {
    list.sort(better);
    list.length = keep;
  }
  list.push(item);
}
const byNewHigh = (a: RankedTrade, b: RankedTrade) => b.price - a.price || b.dealDate.localeCompare(a.dealDate);
const byVolume = (a: RankedVolume, b: RankedVolume) => b.count - a.count || b.latestDate.localeCompare(a.latestDate);

export class TradeRankingCollector {
  private today = kstToday();
  private latestDealDate = "";
  private buckets = new Map<string, Bucket>();
  /** 새 신고를 수집한 날짜별 건수. 오늘 수집이 실패했으면 가장 최근에 수집한 날을 '전일'로 보여준다. */
  private reportedByDay = new Map<string, number>();

  private bucket(period: string, scope: string) {
    const key = `${period}|${scope}`;
    let b = this.buckets.get(key);
    if (!b) { b = emptyBucket(); this.buckets.set(key, b); }
    return b;
  }

  /** 한 단지의 거래(이미 이 단지로 확인된 행)를 넣는다. */
  add(apartment: Record<string, any>, rows: Record<string, any>[]) {
    const valid = rows.filter((r) => r.trade_type === "매매" && !r.is_canceled && !String(r.cancel_date || "").trim() && Number(r.price) > 0 && Number(r.area_sqm) > 0 && r.deal_date);
    // 한 단지에서 하루에 BULK_SAME_DAY건 이상 계약된 날은 분양 전환·일괄 매각으로 보고 순위에서 뺀다
    // (예: 공공임대 분양 전환으로 하루 175건). 시장 거래량·신고가를 왜곡하기 때문.
    const perDay = new Map<string, number>();
    for (const r of valid) perDay.set(String(r.deal_date), (perDay.get(String(r.deal_date)) || 0) + 1);
    const sales = valid
      .filter((r) => (perDay.get(String(r.deal_date)) || 0) < BULK_SAME_DAY)
      .sort((a, b) => String(a.deal_date).localeCompare(String(b.deal_date)));
    if (!sales.length) return;
    const last = String(sales[sales.length - 1].deal_date);
    if (last > this.latestDealDate && last <= this.today) this.latestDealDate = last;

    const base = {
      id: String(apartment.id),
      name: String(apartment.name || ""),
      region: String(apartment.region || ""),
      district: String(apartment.district || apartment.umd_nm || ""),
    };
    const scope = scopeOf(base.region);
    const district = districtScopeOf(base.region);
    const scopes = ["전국", ...(scope ? [scope] : []), ...(district ? [district] : [])];

    // 같은 평형(전용면적 정수부)의 날짜순 최고가를 따라가며, 이전 최고가를 넘은 거래를 신고가로 본다.
    // 같은 날 거래끼리는 비교하지 않는다 (같은 날 여러 건이 서로를 신고가로 만들지 않도록).
    const highByArea = new Map<number, { price: number; date: string }>();
    const marked: { row: Record<string, any>; prev: { price: number; date: string } }[] = [];
    let i = 0;
    while (i < sales.length) {
      const day = String(sales[i].deal_date);
      const sameDay: Record<string, any>[] = [];
      while (i < sales.length && String(sales[i].deal_date) === day) sameDay.push(sales[i++]);
      for (const row of sameDay) {
        const prev = highByArea.get(Math.floor(Number(row.area_sqm)));
        if (prev && Number(row.price) > prev.price) marked.push({ row, prev });
      }
      for (const row of sameDay) {
        const area = Math.floor(Number(row.area_sqm));
        const prev = highByArea.get(area);
        if (!prev || Number(row.price) > prev.price) highByArea.set(area, { price: Number(row.price), date: day });
      }
    }

    // 신고 기준 전일: 오늘 갱신에서 처음 들어온 거래 (계약은 최근 60일 안)
    const recentFrom = daysBefore(this.today, 60);
    const reportWindows = Array.from({ length: REPORT_LOOKBACK_DAYS }, (_, i) => daysBefore(this.today, i)).flatMap((day) => {
      const rows = sales.filter((r) => r.seen_at === day && String(r.deal_date) >= recentFrom);
      if (!rows.length) return [];
      this.reportedByDay.set(day, (this.reportedByDay.get(day) || 0) + rows.length);
      return [{ period: `1d@${day}`, from: recentFrom, to: this.today, rows }];
    });

    const windows: { period: string; from: string; to: string; rows?: Record<string, any>[] }[] = [
      ...reportWindows,
      // 신고 시점 기록이 아직 없을 때를 위한 예전 방식: 어제 계약
      { period: "1d-contract", from: daysBefore(this.today, 1), to: daysBefore(this.today, 1) },
      ...RANKING_PERIODS.filter((days) => days !== 1).map((days) => ({ period: `${days}d` as RankingPeriod, from: daysBefore(this.today, days - 1), to: this.today })),
    ];
    for (const { period, from, to, rows: picked } of windows) {
      const inWindow = picked ?? sales.filter((r) => String(r.deal_date) >= from && String(r.deal_date) <= to);
      if (!inWindow.length) continue;
      const latest = inWindow[inWindow.length - 1];
      const trade = (row: Record<string, any>): RankedTrade => ({
        ...base, areaSqm: Number(row.area_sqm), floor: row.floor == null ? null : Number(row.floor), price: Number(row.price), dealDate: String(row.deal_date),
      });
      const top = inWindow.reduce((a, b) => (Number(b.price) > Number(a.price) ? b : a));
      const highs = picked
        ? marked.filter(({ row }) => picked.includes(row))
        : marked.filter(({ row }) => String(row.deal_date) >= from && String(row.deal_date) <= to);
      const bestHigh = highs.reduce<(typeof highs)[number] | null>((a, b) => (!a || Number(b.row.price) > Number(a.row.price) ? b : a), null);
      const volume: RankedVolume = {
        ...base, count: inWindow.length, latestPrice: Number(latest.price), latestAreaSqm: Number(latest.area_sqm), latestDate: String(latest.deal_date),
        households: Number(apartment.household_count) || null,
      };
      for (const s of scopes) {
        const b = this.bucket(period, s);
        b.tradeCount += inWindow.length;
        b.newHighCount += highs.length;
        pushTop(b.priciest, trade(top), byNewHigh);
        // 실거래가: 한 단지라도 비싼 거래는 모두 순위에 (상위 TRADES_TOP건만 남긴다)
        for (const row of [...inWindow].sort((x, y) => Number(y.price) - Number(x.price)).slice(0, TRADES_TOP)) pushTop(b.trades, trade(row), byNewHigh, TRADES_TOP);
        pushTop(b.volume, volume, byVolume);
        // 한 단지는 순위에 한 번만: 그 단지의 기간 내 가장 비싼 신고가 거래
        if (bestHigh) pushTop(b.newHighs, { ...trade(bestHigh.row), prevHigh: bestHigh.prev.price, prevHighDate: bestHigh.prev.date }, byNewHigh);
      }
    }
  }

  result(): TradeRankings {
    const periods = {} as TradeRankings["periods"];
    const reportedDay = [...this.reportedByDay.keys()].sort().pop();
    const oneDayBasis = reportedDay ? "reported" : "contract";
    for (const days of RANKING_PERIODS) {
      const period = `${days}d` as RankingPeriod;
      // 전일은 신고 기준 기록이 있으면 그것을, 없으면 어제 계약 기준을 쓴다
      const source = period !== "1d" ? period : reportedDay ? `1d@${reportedDay}` : "1d-contract";
      periods[period] = {};
      for (const [key, b] of this.buckets) {
        if (!key.startsWith(`${source}|`)) continue;
        const scope = key.slice(source.length + 1);
        periods[period][scope] = {
          tradeCount: b.tradeCount,
          newHighCount: b.newHighCount,
          newHighs: [...b.newHighs].sort(byNewHigh).slice(0, TOP),
          volume: [...b.volume].sort(byVolume).slice(0, TOP),
          priciest: [...b.priciest].sort(byNewHigh).slice(0, TOP),
          trades: [...b.trades].sort(byNewHigh).slice(0, TRADES_TOP),
        };
      }
    }
    return { version: 1, generatedAt: new Date().toISOString(), today: this.today, latestDealDate: this.latestDealDate, oneDayBasis, reportedDay, periods };
  }
}
