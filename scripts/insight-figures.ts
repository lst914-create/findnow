/**
 * 가이드 글에 넣는 그림을 만든다. 숫자는 글의 표에서 읽으므로 표를 고치면 다시 실행한다.
 *   npx tsx scripts/insight-figures.ts   (윈도우의 맑은 고딕을 쓴다)
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { INSIGHT_ARTICLES } from "../src/data/insightArticles";

const W = 480, PAD = 24, SCALE = 1280 / W;
const COLORS = ["#257de0", "#f47230", "#00b894"];
const INK = "#0f172a", SUB = "#475569", MUTE = "#94a3b8", LINE = "#e2e8f0";
const REAL = "자료: 국토교통부 실거래가, 찾아줘 집계";
const RENT = "자료: 국토교통부 전월세 신고, 찾아줘 집계";

type Row = { label: string; values: (number | null)[]; texts: string[]; dim?: boolean };
type Step = { tag?: string; title: string; sub?: string };
type Lane = { name: string; steps: string[]; from: number; note: string };
type Fig = {
  slug: string; section: number; title: string; sub?: string; source: string; caption: string;
  rows?: Row[]; series?: string[];
  line?: { labels: string[]; series: { name: string; values: (number | null)[] }[] };
  steps?: Step[]; arrows?: boolean; lanes?: Lane[];
};

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const width = (s: string, size: number) => [...s].reduce((n, c) => n + (/[ -~·]/.test(c) ? 0.56 : 0.95), 0) * size;
const text = (x: number, y: number, s: string, size: number, o: { fill?: string; bold?: boolean; end?: boolean; mid?: boolean } = {}) =>
  `<text x="${x}" y="${y}" font-size="${size}" fill="${o.fill ?? INK}"${o.bold ? ' font-weight="700"' : ""}${o.end ? ' text-anchor="end"' : o.mid ? ' text-anchor="middle"' : ""}>${esc(s)}</text>`;
/** 기준선 쪽은 각지고 값 쪽만 둥근 막대 */
function bar(x0: number, x1: number, y: number, h: number, fill: string) {
  const w = Math.abs(x1 - x0), r = Math.min(4, w), d = x1 >= x0 ? 1 : -1;
  if (w < 0.5) return "";
  return `<path fill="${fill}" d="M${x0} ${y}H${x1 - d * r}Q${x1} ${y} ${x1} ${y + r}V${y + h - r}Q${x1} ${y + h} ${x1 - d * r} ${y + h}H${x0}Z"/>`;
}

/** "3억 6,700만 원"은 만 원 단위로, 나머지는 첫 숫자를 읽는다 */
function num(cell: string): number | null {
  const s = cell.replace(/,/g, "").replace(/^약 |^최대 /, "");
  if (cell === "기준") return 0;
  const eok = s.match(/([\d.]+)억/), man = s.match(/([\d.]+)만/);
  if (eok || man) return (eok ? Number(eok[1]) * 10000 : 0) + (man ? Number(man[1]) : 0);
  const m = s.match(/[-+]?[\d.]+/);
  if (!m) return null;
  return /개월/.test(s) ? Number(m[0]) / 12 : Number(m[0]);
}
function article(slug: string) {
  const a = INSIGHT_ARTICLES.find((x) => x.slug === slug);
  if (!a) throw new Error(`글 없음: ${slug}`);
  return a;
}
function table(slug: string, section: number) {
  const t = article(slug).sections[section]?.table;
  if (!t) throw new Error(`표 없음: ${slug} ${section}`);
  return t;
}
const rows = (slug: string, section: number, cols: number[], o: { take?: number; label?: (r: string[]) => string } = {}): Row[] =>
  table(slug, section).rows.slice(0, o.take).map((r) => ({
    label: o.label ? o.label(r) : r[0], values: cols.map((c) => num(r[c])), texts: cols.map((c) => r[c].replace(/^약 /, "")),
  }));

const F: Fig[] = [
  { slug: "data-canceled-apartment-deals", section: 1, title: "취소율은 출렁여도 깨진 계약은 1%", sub: "계약한 분기별 아파트 매매 취소 비율", series: ["취소 전체", "짝이 없는 취소"], rows: rows("data-canceled-apartment-deals", 1, [1, 2]), source: REAL, caption: "취소 전체는 4.45%에서 8.18%까지 움직였지만, 다시 신고된 것을 빼면 0.81~1.13%였습니다." },
  { slug: "data-jeonse-renewal-increase", section: 1, title: "요구권을 쓰면 5% 넘는 인상이 없었다", sub: "재계약 때 보증금 변화별 비율, 2026년 6~11월", series: ["갱신요구권 씀", "표시 없음"], rows: rows("data-jeonse-renewal-increase", 1, [1, 2], { take: 5 }), source: RENT, caption: "갱신요구권을 쓴 재계약은 5% 안팎에 몰렸고, 표시가 없는 재계약은 44.1%가 5%를 넘겼습니다." },
  { slug: "data-first-floor-discount", section: 0, title: "1층은 8.4%, 4층은 2.5% 쌌다", sub: "같은 단지·면적의 5층 이상 거래와 비교", rows: rows("data-first-floor-discount", 0, [1]), source: REAL, caption: "층이 낮을수록 할인 폭이 커집니다. 값은 중앙값입니다." },
  { slug: "data-high-floor-and-price-gap", section: 1, title: "층보다 같은 달의 가격 차이가 컸다", sub: "층에 따른 차이와 한 달 안의 최고·최저가 차이", rows: [...rows("data-high-floor-and-price-gap", 0, [1], { label: (r) => `${r[0]} (5~14층 대비)` }), { label: "같은 달 최고가와 최저가", values: [9.2], texts: ["9.2%"] }], source: REAL, caption: "고층의 웃돈은 1~2%였지만, 같은 면적이 한 달에 네 건 이상 팔린 경우 최고가와 최저가는 9.2% 벌어졌습니다." },
  { slug: "data-59-vs-84-price-per-area", section: 0, title: "서울은 59㎡가 면적당 23.4% 비쌌다", sub: "84㎡와 비교한 59㎡의 ㎡당 가격", rows: rows("data-59-vs-84-price-per-area", 0, [1]), source: REAL, caption: "수도권에서 멀어질수록 두 평형의 면적당 가격 차이가 줄어듭니다." },
  { slug: "data-jeonse-ratio-by-region", section: 0, title: "서울 50.5%, 충북 82.5%", sub: "시·도별 전세가율 (중앙값)", rows: rows("data-jeonse-ratio-by-region", 0, [1]), source: REAL, caption: "서울과 세종만 50% 안팎이고 나머지 지역은 69%를 넘습니다." },
  { slug: "data-jeonse-ratio-by-price", section: 0, title: "비싼 집일수록 전세가율이 낮다", sub: "매매가별 전세가율 (중앙값)", rows: rows("data-jeonse-ratio-by-price", 0, [1]), source: REAL, caption: "3억 원 미만은 83.3%, 15억 원 이상은 42.2%로 두 배 가까이 차이가 납니다." },
  { slug: "data-new-apartment-premium", section: 0, title: "신축 웃돈은 지방이 더 컸다", sub: "준공 21~30년 아파트와 비교한 면적당 가격", series: ["수도권", "지방"], rows: rows("data-new-apartment-premium", 0, [2, 3]), source: REAL, caption: "준공 5년 이하 아파트는 수도권에서 68.0%, 지방에서 122.1% 비쌌습니다." },
  { slug: "data-station-distance-price", section: 0, title: "역세권 웃돈, 연식을 맞추면 줄어든다", sub: "역 800m~1.5km 단지와 비교한 면적당 가격", series: ["수도권 전체", "준공 11~30년끼리"], rows: rows("data-station-distance-price", 0, [1, 2]), source: REAL, caption: "역 400m 이내의 웃돈은 20.6%지만 비슷한 연식끼리 비교하면 11.9%로 줄어듭니다." },
  { slug: "data-large-complex-premium", section: 0, title: "세대수가 많을수록 비쌌다", sub: "300세대 미만 단지와 비교한 면적당 가격", series: ["전체 단지", "준공 11~30년끼리"], rows: rows("data-large-complex-premium", 0, [1, 2]), source: REAL, caption: "1,500세대 이상은 72.2% 비쌌고, 비슷한 연식끼리 비교해도 43.0% 차이가 났습니다." },
  { slug: "data-elementary-school-distance", section: 0, title: "학교 바로 앞이라고 더 비싸진 않았다", sub: "초등학교 400m 초과 단지와 비교한 면적당 가격", series: ["전체 단지", "준공 11~30년끼리"], rows: rows("data-elementary-school-distance", 0, [1, 2]), source: REAL, caption: "200m 이내 단지의 차이는 1%가 되지 않았습니다." },
  { slug: "data-monthly-rent-conversion-rate", section: 0, title: "전월세 전환율은 서울이 가장 낮다", sub: "시·도별 전월세 전환율 (중앙값, 연)", rows: rows("data-monthly-rent-conversion-rate", 0, [1]), source: RENT, caption: "같은 보증금을 월세로 바꿀 때 서울은 연 4.8%, 전남은 6.8%가 적용됐습니다." },
  { slug: "data-price-change-2026", section: 0, title: "서울 19.4% 상승, 강원 2.2% 하락", sub: "2025년 9~11월과 2026년 9~11월 비교 (중앙값)", rows: rows("data-price-change-2026", 0, [1]), source: REAL, caption: "서울과 경기만 크게 올랐고 나머지 지역은 대부분 4% 안쪽에서 움직였습니다." },
  { slug: "data-monthly-trade-volume", section: 0, title: "9월부터는 1년 전보다 거래가 적었다", sub: "월별 전국 아파트 매매 건수 (계약일 기준)", line: { labels: table("data-monthly-trade-volume", 0).rows.map((r) => r[0]), series: [2, 1].map((c) => ({ name: table("data-monthly-trade-volume", 0).head[c], values: table("data-monthly-trade-volume", 0).rows.map((r) => num(r[c])) })) }, source: REAL, caption: "2026년 1월은 1년 전의 두 배에 가까웠지만 9~11월은 모두 1년 전보다 적었습니다. 2026년 12월은 집계 중입니다." },

  { slug: "real-estate-price-guide", section: 5, title: "여섯 건 가운데 비교에 쓸 거래는 세 건", sub: "본문 예시: 전용 84㎡의 석 달 거래", rows: [["12층", 83000, "8억 3천만"], ["7층", 81000, "8억 1천만"], ["18층", 84000, "8억 4천만"], ["1층 (제외)", 74000, "7억 4천만"], ["3층 (제외)", 79000, "7억 9천만"], ["9층 직거래 (보류)", 69000, "6억 9천만"]].map(([l, v, t], i) => ({ label: String(l), values: [Number(v)], texts: [String(t)], dim: i > 2 })), source: "설명을 위한 가정입니다", caption: "저층과 이유를 모르는 직거래를 빼면 가운데 값은 8억 3천만 원입니다." },
  { slug: "jeonse-ratio-gap-risk", section: 1, title: "전셋값이 10% 내리면 필요한 현금", sub: "매매가 5억 원, 전세가율별", rows: rows("jeonse-ratio-gap-risk", 1, [3], { label: (r) => `전세가율 ${r[0]}` }), source: "본문 표의 계산 예시", caption: "전세가율이 높을수록 처음 든 돈은 적지만 돌려줄 때 부족한 돈은 커집니다." },
  { slug: "redevelopment-stages-guide", section: 0, title: "정비사업 단계마다 정해지는 것", steps: table("redevelopment-stages-guide", 0).rows.map((r) => ({ title: r[0], sub: r[1] })), arrows: true, source: "근거: 도시 및 주거환경정비법", caption: "내가 낼 돈의 윤곽은 분양신청 때 처음 나오고, 준공 때 정산까지 끝나야 확정됩니다." },
  { slug: "redevelopment-checklist", section: 0, title: "계약 전에 이 순서로 확인하세요", steps: [["구역과 단계", "토지이음, 구청 고시문"], ["새 아파트를 받는 물건인지", "조합에 주소와 소유자 이름으로 확인"], ["조합원 자격 승계", "관리처분인가 예상일, 토지거래허가"], ["총투자금", "매매가 + 분담금 + 세금 + 이자"], ["버틸 여유", "2년 지연, 공사비 인상까지 계산"]].map(([title, sub]) => ({ title, sub })), arrows: true, source: "찾아줘 정리", caption: "앞 단계에서 막히면 뒤의 계산은 의미가 없습니다." },
  { slug: "subscription-score-guide", section: 0, title: "84점은 부양가족 비중이 가장 크다", sub: "청약 가점 항목별 최고 점수", rows: rows("subscription-score-guide", 0, [2], { take: 3 }), source: "근거: 주택공급에 관한 규칙 별표 1", caption: "부양가족 한 명은 5점으로, 무주택 기간 2년 6개월과 같은 점수입니다." },
  { slug: "special-supply-comparison", section: 0, title: "유형마다 나오는 물량이 다르다", sub: "민영주택 85㎡ 이하 특별공급의 최대 비율", rows: rows("special-supply-comparison", 0, [2]), source: "근거: 주택공급에 관한 규칙", caption: "생애최초는 공공택지인지에 따라 17%와 7%로 갈립니다. 막대는 공공택지 기준입니다." },
  { slug: "location-value-factors", section: 7, title: "역은 값에 보이고 학교 거리는 약했다", sub: "가까운 단지와 먼 단지의 면적당 가격 차이", series: ["전체 단지", "준공 11~30년끼리"], rows: rows("location-value-factors", 0, [1, 2], { take: 2, label: (r) => r[0].replace(/ \(.*/, "") }), source: REAL, caption: "역은 800m~1.5km, 초등학교는 400m 초과 단지와 비교한 값입니다." },
  { slug: "floor-plan-59-vs-84", section: 7, title: "59㎡의 면적당 웃돈은 지역마다 다르다", sub: "84㎡와 비교한 59㎡의 ㎡당 가격", rows: rows("data-59-vs-84-price-per-area", 0, [1]).filter((r) => ["서울", "경기", "부산", "대구", "전북", "광주"].includes(r.label)), source: REAL, caption: "차이가 큰 서울에서는 84㎡가 면적당으로 싸고, 광주와 전북은 거의 같습니다." },
  { slug: "mortgage-dsr-ltv-guide", section: 2, title: "같은 소득도 지역에 따라 한도가 다르다", sub: "DSR 40%, 연 4.5%, 30년, 다른 빚 없음", series: ["수도권·규제지역", "지방"], rows: rows("mortgage-dsr-ltv-guide", 2, [1, 2], { label: (r) => `연 소득 ${r[0]}` }), source: "본문 표의 계산 예시", caption: "DSR만 계산한 금액입니다. 실제 한도는 LTV와 금액 상한을 함께 적용한 가장 작은 값입니다." },
  { slug: "contract-due-diligence", section: 0, title: "계약 전부터 잔금까지 다섯 번 확인", steps: [["가계약금 전", "등기부 세 부분, 반환 조건 문자"], ["집을 볼 때", "건축물대장과 실제 구조 비교"], ["계약 당일", "소유자 신분증, 소유자 이름 계좌"], ["특약 작성", "누가, 언제까지, 어기면 어떻게"], ["잔금일", "등기부 다시 확인, 말소와 동시에 이체"]].map(([title, sub]) => ({ title, sub })), arrows: true, source: "찾아줘 정리", caption: "등기부는 한 번이 아니라 가계약, 계약, 잔금 때 세 번 떼어 봅니다." },
  { slug: "new-town-gtx-checkpoint", section: 0, title: "첫 입주와 철도 개통은 3년 차이", steps: [{ tag: "2028년", title: "왕숙 첫 입주", sub: "예정" }, { tag: "2029년 7월", title: "2026년 11월 공고 단지 입주", sub: "예정" }, { tag: "2031년", title: "GTX-B, 강동하남남양주선 개통", sub: "목표, 늦어질 수 있음" }], arrows: true, source: "보도된 일정 정리 (2026년 하반기 기준)", caption: "일정이 그대로 지켜져도 첫 입주민은 약 3년을 철도 없이 지내야 합니다." },
  { slug: "regional-infra-guide", section: 3, title: "같은 동네를 세 번 가 보세요", steps: [["평일 아침 8시", "역과 학교 가는 길, 버스 자리, 출차 줄"], ["평일 밤 10시", "이중주차, 가로등, 상가 소음"], ["주말 낮", "공원과 마트의 붐빔, 주변 도로 정체"]].map(([title, sub]) => ({ title, sub })), source: "찾아줘 정리", caption: "시간대마다 보이는 문제가 다릅니다." },
  { slug: "first-time-homebuyer-checklist", section: 7, title: "잔금일에서 거꾸로 세운 준비 일정", steps: table("first-time-homebuyer-checklist", 7).rows.map((r) => { const [title, ...rest] = r[1].split(", "); return { tag: r[0], title, sub: rest.join(", ") }; }), arrows: true, source: "찾아줘 정리", caption: "대출과 허가에 시간이 걸리므로 넉 달 전에는 시작하는 편이 안전합니다." },
  { slug: "redevelopment-contribution-guide", section: 1, title: "공사비가 10% 오르면 5,400만 원 더", sub: "총사업비별 분담금 (평가액 3억, 분양가 7억 원)", rows: rows("redevelopment-contribution-guide", 1, [3], { label: (r) => `총사업비 ${r[0]}` }), source: "본문 표의 계산 예시", caption: "평가액과 분양가가 그대로여도 총사업비가 늘면 분담금이 커집니다." },
  { slug: "apt-supply-volume-market-guide", section: 1, title: "뉴스의 ‘공급’은 네 가지 단계", steps: table("apt-supply-volume-market-guide", 1).rows.map((r) => ({ title: r[0], sub: r[1] })), arrows: true, source: "찾아줘 정리", caption: "전세 시장에 바로 영향을 주는 것은 마지막 단계인 입주 물량입니다." },
  { slug: "jeonse-deposit-safety-guide", section: 2, title: "경매에서 먼저 받는 금액의 한도", sub: "지역별 최우선변제금", rows: rows("jeonse-deposit-safety-guide", 2, [2]), source: "근거: 주택임대차보호법 시행령 제10·11조", caption: "보증금이 지역별 기준 금액 이하일 때만 적용됩니다." },
  { slug: "official-price-vs-market-price", section: 5, title: "한 집에 붙은 네 가지 가격", sub: "본문 예시: 수도권 비규제지역 아파트", rows: [["호가", 105000, "10억 5천만"], ["실거래가", 100000, "10억"], ["은행 시세", 97000, "9억 7천만"], ["공시가격", 69000, "6억 9천만"]].map(([l, v, t]) => ({ label: String(l), values: [Number(v)], texts: [String(t)] })), source: "설명을 위한 가정입니다", caption: "협상은 실거래가, 대출은 은행 시세, 보유세는 공시가격으로 계산합니다." },
  { slug: "apartment-acquisition-tax-guide", section: 1, title: "집값이 오르면 취득세율도 오른다", sub: "1주택, 전용 85㎡ 이하의 취득세 합계", rows: rows("apartment-acquisition-tax-guide", 1, [2]), source: "근거: 지방세법 제11조", caption: "6억 원에서 9억 원 사이에는 세율이 1%에서 3%로 조금씩 올라갑니다." },
  { slug: "subscription-disqualification-mistakes", section: 0, title: "부적격보다 재당첨 제한이 훨씬 길다", sub: "당첨이 제한되는 기간", rows: rows("subscription-disqualification-mistakes", 0, [2], { label: (r) => `${r[0]} · ${r[1]}` }), source: "근거: 주택공급에 관한 규칙", caption: "부적격은 실수로 취소된 경우, 재당첨 제한은 정상으로 당첨된 경우에 적용됩니다." },
  { slug: "redevelopment-vs-reconstruction", section: 0, title: "거래가 묶이는 시점이 다르다", sub: "투기과열지구에서 조합원 자격 승계가 제한되는 때", lanes: [{ name: "재개발", from: 3, note: "관리처분인가 뒤 제한" }, { name: "재건축", from: 1, note: "조합설립인가 뒤 제한" }].map((l) => ({ ...l, steps: ["정비구역 지정", "조합설립인가", "사업시행인가", "관리처분인가", "준공"] })), source: "근거: 도시 및 주거환경정비법 제39조", caption: "재건축은 조합이 설립되면, 재개발은 관리처분인가가 나면 원칙적으로 산 사람이 조합원이 될 수 없습니다." },
];

function draw(f: Fig): { svg: string; height: number } {
  const out: string[] = [];
  let y = 42;
  if (width(f.title, 22) > W - PAD * 2 + 8) console.warn("제목이 김:", f.title);
  out.push(text(PAD, y, f.title, 22, { bold: true }));
  if (f.sub) { y += 26; out.push(text(PAD, y, f.sub, 15, { fill: SUB })); }
  const names = f.series ?? f.line?.series.map((s) => s.name) ?? [];
  if (names.length > 1) {
    y += 28; let x = PAD;
    names.forEach((n, i) => { out.push(`<rect x="${x}" y="${y - 11}" width="12" height="12" rx="3" fill="${COLORS[i]}"/>`, text(x + 18, y, n, 15, { fill: SUB })); x += 18 + width(n, 15) + 18; });
  }
  y += 20;

  if (f.rows) {
    const vals = f.rows.flatMap((r) => r.values.map((v) => v ?? 0));
    const max = Math.max(0, ...vals), min = Math.min(0, ...vals), n = f.rows[0].values.length;
    const stack = n > 1 || Math.max(...f.rows.map((r) => width(r.label, 16))) > 112;
    const labelW = stack ? 0 : Math.max(...f.rows.map((r) => width(r.label, 16))) + 14;
    const textW = Math.max(...f.rows.flatMap((r) => r.texts.map((t) => width(t, 16)))) + 10;
    const inline = !stack || n > 1; // 막대가 하나인 긴 이름은 값을 이름 줄 오른쪽에 둔다
    const left = PAD + labelW + (min < 0 && inline ? textW : 0);
    const span = W - PAD - left - (inline ? textW : 0);
    const pos = max > 0 ? span : span + (inline ? textW : 0);
    const X = (v: number) => left + ((v - min) / (max - min)) * pos;
    const h = n > 1 ? 16 : 18;
    for (const r of f.rows) {
      if (stack) { y += 18; out.push(text(PAD, y, r.label, 16, { fill: r.dim ? SUB : INK })); if (!inline) out.push(text(W - PAD, y, r.texts[0], 16, { bold: true, end: true })); y += 8; }
      const rowTop = y;
      r.values.forEach((v, i) => {
        const value = v ?? 0, base = r.texts[i] === "기준";
        if (!stack) out.push(text(PAD, y + 15, r.label, 16));
        out.push(bar(X(0), X(value), y, h, r.dim ? "#cbd5e1" : COLORS[i]));
        if (base && i) { y += h + 2; return; }
        if (inline) out.push(value < 0 ? text(X(value) - 6, y + h - 3, r.texts[i], 16, { bold: true, end: true }) : text(X(value) + 6, y + h - 3, r.texts[i], 16, { bold: !base, fill: base ? SUB : INK }));
        y += h + 2;
      });
      if (min < 0) out.push(`<line x1="${X(0)}" x2="${X(0)}" y1="${rowTop - (stack ? 2 : 6)}" y2="${y + (stack ? 0 : 6)}" stroke="${MUTE}" stroke-width="1"/>`);
      y += stack ? 10 : 12;
    }
  }
  if (f.line) {
    const H = 210, x0 = PAD + 44, x1 = W - PAD - 10, top = y + 6, all = 50000;
    const X = (i: number) => x0 + (i / (f.line!.labels.length - 1)) * (x1 - x0), Y = (v: number) => top + H - (v / all) * H;
    for (const g of [0, 10000, 20000, 30000, 40000, 50000]) out.push(`<line x1="${x0}" x2="${x1}" y1="${Y(g)}" y2="${Y(g)}" stroke="${LINE}"/>`, text(x0 - 8, Y(g) + 5, g ? `${g / 10000}만` : "0", 14, { fill: SUB, end: true }));
    f.line.labels.forEach((l, i) => i % 2 === 0 && out.push(text(X(i), top + H + 22, l, 14, { fill: SUB, mid: true })));
    [...f.line.series].map((s, i) => ({ s, i })).reverse().forEach(({ s, i }) => {
      const pts = s.values.map((v, k) => (v == null ? null : [X(k), Y(v)])).filter(Boolean) as number[][];
      out.push(`<path d="M${pts.map((p) => p.join(" ")).join("L")}" fill="none" stroke="${COLORS[i]}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`);
      const [ex, ey] = pts[pts.length - 1]; out.push(`<circle cx="${ex}" cy="${ey}" r="5" fill="${COLORS[i]}" stroke="#fff" stroke-width="2"/>`);
    });
    y = top + H + 34;
  }
  if (f.steps) {
    const tagW = f.steps[0].tag ? Math.max(...f.steps.map((s) => width(s.tag!, 15))) + 26 : 44, h = 58, gap = 10;
    f.steps.forEach((s, i) => {
      if (f.arrows && i) out.push(`<line x1="${PAD + tagW / 2}" x2="${PAD + tagW / 2}" y1="${y - gap}" y2="${y}" stroke="${COLORS[0]}" stroke-width="2"/>`);
      out.push(`<rect x="${PAD}" y="${y}" width="${W - PAD * 2}" height="${h}" rx="10" fill="#f1f5f9"/>`, `<rect x="${PAD}" y="${y}" width="${tagW}" height="${h}" rx="10" fill="${COLORS[0]}"/>`);
      out.push(text(PAD + tagW / 2, y + 35, s.tag ?? String(i + 1), s.tag ? 15 : 18, { fill: "#fff", bold: true, mid: true }));
      out.push(text(PAD + tagW + 14, y + (s.sub ? 25 : 35), s.title, 16.5, { bold: true }));
      if (s.sub) out.push(text(PAD + tagW + 14, y + 46, s.sub, 14.5, { fill: SUB }));
      for (const [t, z] of [[s.title, 16.5], [s.sub ?? "", 14.5]] as const) if (PAD + tagW + 14 + width(t, z) > W - PAD - 4) console.warn("칸을 넘침:", f.slug, t);
      y += h + gap;
    });
  }
  if (f.lanes) {
    const lw = (W - PAD * 2 - 16) / 2;
    f.lanes.forEach((l, k) => {
      const x = PAD + k * (lw + 16); let ly = y + 16;
      out.push(text(x + lw / 2, ly, l.name, 18, { bold: true, mid: true })); ly += 14;
      l.steps.forEach((s, i) => {
        const on = i >= l.from;
        out.push(`<rect x="${x}" y="${ly}" width="${lw}" height="40" rx="8" fill="${on ? COLORS[1] : "#e2e8f0"}"/>`, text(x + lw / 2, ly + 26, s, 16, { mid: true, bold: on, fill: INK }));
        ly += 46;
      });
      out.push(text(x + lw / 2, ly + 16, l.note, 15, { mid: true, fill: SUB }));
      if (k) y = ly + 26;
    });
  }
  y += 14;
  out.push(`<line x1="${PAD}" x2="${W - PAD}" y1="${y}" y2="${y}" stroke="${LINE}"/>`, text(PAD, y + 23, f.source, 13, { fill: SUB }), text(W - PAD, y + 23, "findnow.co.kr", 13, { fill: SUB, end: true }));
  const height = Math.ceil(y + 38);
  return { height, svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${W * SCALE}" height="${Math.round(height * SCALE)}" viewBox="0 0 ${W} ${height}" font-family="Malgun Gothic"><rect width="${W}" height="${height}" fill="#fff"/>${out.join("")}</svg>` };
}

/** 그림을 못 보는 사람과 검색 로봇이 읽을 설명 */
function altOf(f: Fig) {
  const body = f.rows ? f.rows.slice(0, 6).map((r) => `${r.label} ${r.texts.map((t, i) => (f.series ? `${f.series[i]} ${t}` : t)).join(", ")}`).join("; ")
    : f.steps ? f.steps.map((s) => [s.tag, s.title].filter(Boolean).join(" ")).join(" → ")
    : f.lanes ? f.lanes.map((l) => `${l.name}은 ${l.note}`).join(", ") : f.line!.series.map((s) => s.name).join("과 ") + " 비교 그래프";
  return `${f.title}. ${f.sub ? `${f.sub}: ` : ""}${body}`;
}

async function main() {
  const dir = path.join("public", "images", "insights");
  fs.mkdirSync(dir, { recursive: true });
  const manifest: Record<string, object> = {};
  await Promise.all(F.map(async (f) => {
    if (!article(f.slug).sections[f.section]) throw new Error(`위치 없음: ${f.slug}`);
    const { svg, height } = draw(f);
    await sharp(Buffer.from(svg)).png({ palette: true, colours: 64, compressionLevel: 9 }).toFile(path.join(dir, `${f.slug}.png`));
    manifest[f.slug] = { section: f.section, src: `/images/insights/${f.slug}.png`, width: 1280, height: Math.round(height * SCALE), alt: altOf(f), caption: f.caption };
  }));
  const sorted = Object.fromEntries(F.map((f) => [f.slug, manifest[f.slug]]));
  fs.writeFileSync("src/data/articleFigures.json", JSON.stringify(sorted, null, 2) + "\n");
  const missing = INSIGHT_ARTICLES.filter((a) => !sorted[a.slug]).map((a) => a.slug);
  console.log(`그림 ${F.length}장`, missing.length ? `빠진 글: ${missing}` : "모든 글 포함");
}
main().catch((e) => { console.error(e); process.exit(1); });
