import { supplyPyeongFromArea } from "@/lib/representativePrice";
import { BULK_SAME_DAY, districtScopeOf, scopeOf } from "@/lib/tradeRankings";

/**
 * 지역 평당가 비교 (단지 상세의 "지역 평당가 비교").
 *
 * 매일 지도 가격 인덱스를 만들 때 이미 읽는 거래로 함께 집계해, 시·군·구마다 파일 하나로 저장한다.
 * - 평당가: 평형대별 매매가 합계 ÷ 공급평형 합계. 최근 3개월, 거래가 적으면 최근 1년.
 * - 변동률: 같은 단지·같은 면적의 최근 3개월 평균과 N개월 전 3개월 평균을 견준 뒤 지역으로 모은다.
 *   지역 평균끼리 견주면 그 달에 비싼 단지가 많이 팔린 것만으로 오른 것처럼 보이기 때문이다.
 */
export const BANDS = [10, 20, 30, 40] as const;
export type Band = (typeof BANDS)[number];
export const BAND_LABELS: Record<Band, string> = { 10: "10평대 이하", 20: "20평대", 30: "30평대", 40: "40평대 이상" };
export const CHANGE_MONTHS = [3, 6, 12, 36] as const;
/** 지역 값은 이보다 거래가 적으면 보여 주지 않는다 */
const MIN_REGION = 3;

/** price: 평당가(만원), months: 그 값을 낸 기간, count: 거래 수, change: CHANGE_MONTHS 순서의 변동률(%) */
export type PriceStat = { price: number; months: 3 | 12; count: number; change: (number | null)[] };
export type BandStats = Partial<Record<Band, PriceStat>>;
export type RegionPriceFile = {
  version: 1;
  generatedAt: string;
  today: string;
  sido: string;
  sigungu: string;
  sidoStats: BandStats;
  sigunguStats: BandStats;
  dongs: Record<string, BandStats>;
  apts: Record<string, { name: string; dong: string; stats: BandStats }>;
};

export const regionPriceKey = (sigungu: string) => `transactions/region-price/v1/${Buffer.from(sigungu, "utf8").toString("hex")}.json.gz`;
export const bandOf = (areaSqm: number): Band => Math.min(40, Math.max(10, Math.floor(supplyPyeongFromArea(areaSqm) / 10) * 10)) as Band;

/** 파일을 나누는 시·군·구 이름. 세종은 하나로 맞추고, 뒤에 동 이름이 붙은 "경기 남양주시 다산동"은 시·군·구까지만 쓴다. */
export function sigunguOf(region: string): string | null {
  if (scopeOf(region) === "세종") return "세종 세종시";
  const [sido, city, gu] = String(region || "").trim().split(/\s+/);
  if (!city || !/[시군구]$/.test(city)) return null;
  return districtScopeOf(/시$/.test(city) && /구$/.test(gu || "") ? `${sido} ${city} ${gu}` : `${sido} ${city}`);
}
/** "부발읍 아미리"·"부발읍아미리" → "부발읍" */
export function dongOf(raw: unknown): string {
  const text = String(raw || "").trim();
  return /^(.+?[읍면])\s*.+리$/.exec(text)?.[1] || text.split(" ")[0];
}

type Row = Record<string, unknown>;
type Sale = { day: string; price: number; pyeong: number };
type Sum = { price: number[]; pyeong: number[]; count: number[]; log: number[]; weight: number[] };
const emptySum = (): Sum => ({ price: [0, 0], pyeong: [0, 0], count: [0, 0], log: CHANGE_MONTHS.map(() => 0), weight: CHANGE_MONTHS.map(() => 0) });

/** 오늘에서 n개월 전 날짜. 그 달에 없는 날(31일 등)은 말일로 맞춘다. */
function monthsBefore(day: string, months: number): string {
  const [y, m, d] = day.split("-").map(Number);
  const last = new Date(Date.UTC(y, m - months, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 - months, Math.min(d, last))).toISOString().slice(0, 10);
}
const within = (sales: Sale[], from: string, to: string) => sales.filter((s) => s.day > from && s.day <= to);
/** 가족 간 거래처럼 지나치게 싼 거래를 뺀다 (같은 단지·면적·기간 중간값의 60% 미만) */
function clean(sales: Sale[]): Sale[] {
  if (sales.length < 2) return sales;
  const median = sales.map((s) => s.price).sort((a, b) => a - b)[Math.floor(sales.length / 2)];
  return sales.filter((s) => s.price >= median * 0.6);
}
const mean = (sales: Sale[]) => sales.reduce((n, s) => n + s.price, 0) / sales.length;

function toStat(sum: Sum, min: number): PriceStat | null {
  const i = sum.count[0] >= min ? 0 : 1;
  if (sum.count[i] < min) return null;
  return {
    price: Math.round(sum.price[i] / sum.pyeong[i]),
    months: i ? 12 : 3,
    count: sum.count[i],
    change: sum.log.map((log, k) => (sum.weight[k] >= min ? Math.round((Math.exp(log / sum.weight[k]) - 1) * 10000) / 100 : null)),
  };
}

export class RegionPriceCollector {
  private sums = new Map<string, Map<Band, Sum>>();
  private apts = new Map<string, { name: string; dong: string; sigungu: string }>();
  private sigungus = new Map<string, { sido: string; dongs: Set<string>; apts: string[] }>();
  private marks: { m3: string; m12: string; past: { from: string; to: string }[] };

  constructor(private today = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10)) {
    this.marks = {
      m3: monthsBefore(today, 3), m12: monthsBefore(today, 12),
      past: CHANGE_MONTHS.map((n) => ({ from: monthsBefore(today, n + 3), to: monthsBefore(today, n) })),
    };
  }

  private sum(key: string, band: Band): Sum {
    let bands = this.sums.get(key);
    if (!bands) this.sums.set(key, bands = new Map());
    let sum = bands.get(band);
    if (!sum) bands.set(band, sum = emptySum());
    return sum;
  }

  /** 한 단지의 거래(이미 이 단지로 확인된 행)를 넣는다. */
  add(apartment: Record<string, unknown>, rows: Row[]) {
    const region = String(apartment.region || "");
    const sido = scopeOf(region), sigungu = sigunguOf(region);
    if (!sido || !sigungu) return;
    const live = rows.filter((r) => r.trade_type === "매매" && !r.is_canceled && !String(r.cancel_date || "").trim()
      && Number(r.price) > 0 && Number(r.area_sqm) > 0 && r.deal_date && !(Number(r.floor) <= 1 && r.floor != null));
    // 하루에 몰린 계약은 분양 전환·일괄 매각이라 시세가 아니다 (실거래 순위와 같은 기준)
    const perDay = new Map<string, number>();
    for (const r of live) perDay.set(String(r.deal_date), (perDay.get(String(r.deal_date)) || 0) + 1);
    const byArea = new Map<number, Sale[]>();
    let dong = "";
    for (const r of live) {
      const day = String(r.deal_date).slice(0, 10);
      if ((perDay.get(String(r.deal_date)) || 0) >= BULK_SAME_DAY || day > this.today) continue;
      dong ||= dongOf(r.umd_name);
      const area = Math.floor(Number(r.area_sqm));
      const list = byArea.get(area) || [];
      list.push({ day, price: Number(r.price), pyeong: supplyPyeongFromArea(Number(r.area_sqm)) });
      byArea.set(area, list);
    }
    if (!byArea.size) return;

    const id = String(apartment.id);
    dong ||= dongOf(apartment.district) || "기타";
    const place = this.sigungus.get(sigungu) || { sido, dongs: new Set<string>(), apts: [] };
    this.sigungus.set(sigungu, place);
    place.dongs.add(dong);
    place.apts.push(id);
    this.apts.set(id, { name: String(apartment.name || ""), dong, sigungu });

    const { m3, m12, past } = this.marks;
    for (const [area, sales] of byArea) {
      const targets = [`s|${sido}`, `g|${sigungu}`, `d|${sigungu}|${dong}`, `a|${id}`].map((key) => this.sum(key, bandOf(area)));
      const recent = clean(within(sales, m3, this.today));
      [recent, clean(within(sales, m12, this.today))].forEach((list, i) => {
        for (const s of list) for (const t of targets) { t.price[i] += s.price; t.pyeong[i] += s.pyeong; t.count[i] += 1; }
      });
      if (!recent.length) continue;
      past.forEach(({ from, to }, k) => {
        const before = clean(within(sales, from, to));
        if (!before.length) return;
        const log = Math.log(mean(recent) / mean(before));
        // 두 배 넘게 뛰거나 반토막 난 짝은 잘못 적힌 거래로 본다 (3년은 실제로 그럴 수 있어 넓게 둔다)
        if (Math.abs(log) > (CHANGE_MONTHS[k] >= 36 ? Math.log(3) : Math.log(2))) return;
        const weight = Math.min(recent.length, before.length);
        for (const t of targets) { t.log[k] += log * weight; t.weight[k] += weight; }
      });
    }
  }

  private stats(key: string, min: number): BandStats {
    const out: BandStats = {};
    for (const [band, sum] of this.sums.get(key) || []) { const stat = toStat(sum, min); if (stat) out[band] = stat; }
    return out;
  }

  /** 시·군·구마다 파일 하나 */
  *files(): Generator<RegionPriceFile> {
    const generatedAt = new Date().toISOString();
    for (const [sigungu, place] of this.sigungus) {
      const apts: RegionPriceFile["apts"] = {};
      for (const id of place.apts) {
        const stats = this.stats(`a|${id}`, 1), apt = this.apts.get(id)!;
        if (Object.keys(stats).length) apts[id] = { name: apt.name, dong: apt.dong, stats };
      }
      yield {
        version: 1, generatedAt, today: this.today, sido: place.sido, sigungu,
        sidoStats: this.stats(`s|${place.sido}`, MIN_REGION),
        sigunguStats: this.stats(`g|${sigungu}`, MIN_REGION),
        dongs: Object.fromEntries([...place.dongs].map((dong) => [dong, this.stats(`d|${sigungu}|${dong}`, MIN_REGION)])),
        apts,
      };
    }
  }
}
