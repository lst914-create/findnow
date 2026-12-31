import { FINANCE_GUIDES } from "./guides/finance";
import { LOCATION_GUIDES } from "./guides/location";
import { PRICE_GUIDES } from "./guides/price";
import { REDEVELOPMENT_GUIDES } from "./guides/redevelopment";
import { SUBSCRIPTION_GUIDES } from "./guides/subscription";
import type { GuideBody } from "./guides/types";
import type { GuideMeta, InsightArticle, InsightSection, InsightSource } from "./insightArticles";

const GUIDES: Record<string, GuideBody> = {
  ...PRICE_GUIDES, ...FINANCE_GUIDES, ...REDEVELOPMENT_GUIDES, ...SUBSCRIPTION_GUIDES, ...LOCATION_GUIDES,
};

/** 기본 가이드에 덧붙이는 공식 확인처와, 2026-12-31에 집계한 실거래 분석 문단 */
const SITE = {
  molit: { label: "국토교통부 실거래가 공개시스템", url: "https://rt.molit.go.kr" },
  apply: { label: "한국부동산원 청약홈", url: "https://www.applyhome.co.kr" },
  iros: { label: "대법원 인터넷등기소", url: "https://www.iros.go.kr" },
  gov: { label: "정부24 (건축물대장 발급)", url: "https://www.gov.kr" },
  wetax: { label: "위택스 (취득세·재산세)", url: "https://www.wetax.go.kr" },
  hometax: { label: "국세청 홈택스 (양도소득세·종합부동산세)", url: "https://www.hometax.go.kr" },
  hug: { label: "주택도시보증공사 (전세보증금 반환보증)", url: "https://www.khug.or.kr" },
  hf: { label: "한국주택금융공사 (보금자리론)", url: "https://www.hf.go.kr" },
  cleanup: { label: "서울시 정비사업 정보몽땅", url: "https://cleanup.seoul.go.kr" },
  eum: { label: "토지이음 (도시계획·고시)", url: "https://www.eum.go.kr" },
  kapt: { label: "공동주택관리정보시스템 K-apt", url: "https://www.k-apt.go.kr" },
  law: { label: "국가법령정보센터", url: "https://www.law.go.kr" },
  price: { label: "부동산 공시가격 알리미", url: "https://www.realtyprice.kr" },
  rone: { label: "한국부동산원 부동산통계정보", url: "https://www.reb.or.kr/r-one" },
  fsc: { label: "금융위원회 (대출 규제 발표)", url: "https://www.fsc.go.kr" },
  school: { label: "학구도안내서비스", url: "https://schoolzone.emac.kr" },
} satisfies Record<string, InsightSource>;

type Extra = { sources: InsightSource[]; section?: InsightSection };
const DATA_HEADING = "실거래로 확인해 보면";

const EXTRAS: Record<string, Extra> = {
  "real-estate-price-guide": {
    sources: [SITE.molit],
    section: { heading: DATA_HEADING, paragraphs: [
      "2025년부터 2026년 말까지 전국에서 팔린 1층 아파트 2만 9,915건을 같은 단지·같은 면적의 5층 이상 거래와 비교했더니 중앙값으로 8.4% 낮았습니다. 1층을 섞어 평균을 내면 거래가 적은 단지일수록 시세가 실제보다 낮게 보인다는 뜻입니다.",
      "한 달에 네 건 이상 팔린 같은 면적의 가격도 가장 비싼 거래와 가장 싼 거래가 보통 9.2% 벌어졌습니다. 최근 한 건만 보고 시세를 정하면 안 되는 이유입니다.",
    ] },
  },
  "jeonse-ratio-gap-risk": {
    sources: [SITE.molit, SITE.hug, SITE.iros],
    section: { heading: DATA_HEADING, paragraphs: [
      "최근 1년 동안 매매와 전세가 모두 있는 2만 6,039개 평형으로 계산한 전세가율은 중앙값 70%였고, 네 곳 중 한 곳은 80%를 넘었습니다. 서울은 50.5%, 충북은 82.5%로 지역마다 기준이 크게 다릅니다.",
      "매매가 3억 원 미만 아파트는 83.3%로 여유가 특히 적었습니다. 전국 평균보다 내가 보는 단지의 비율을 직접 계산해 보는 것이 중요합니다.",
    ] },
  },
  "redevelopment-stages-guide": { sources: [SITE.eum, SITE.cleanup, SITE.law] },
  "redevelopment-checklist": { sources: [SITE.eum, SITE.cleanup, SITE.gov] },
  "subscription-score-guide": { sources: [SITE.apply, SITE.law] },
  "special-supply-comparison": { sources: [SITE.apply, SITE.law] },
  "location-value-factors": {
    sources: [SITE.molit, SITE.school],
    section: { heading: DATA_HEADING, paragraphs: [
      "수도권에서 역까지 400m 이내인 단지는 같은 시·군·구의 800m~1.5km 단지보다 면적당 20.6% 비쌌습니다. 다만 준공 11~30년 된 단지끼리만 비교하면 11.9%로 줄어, 역 주변에 신축이 많은 영향이 섞여 있었습니다.",
      "초등학교는 결과가 달랐습니다. 200m 이내 단지와 400m 넘게 떨어진 단지의 차이는 0.9%뿐이었습니다. 학교까지의 거리만으로는 웃돈의 근거가 약하므로 통학로와 배정 학교를 함께 확인해야 합니다.",
    ] },
  },
  "floor-plan-59-vs-84": {
    sources: [SITE.molit],
    section: { heading: DATA_HEADING, paragraphs: [
      "두 평형이 모두 거래된 3,727개 단지를 비교하니 82.1%에서 59㎡의 면적당 가격이 더 비쌌습니다. 차이는 전국 11.8%, 서울 23.4%였습니다.",
      "총액으로는 59㎡에서 84㎡로 넓힐 때 중앙값 8,700만 원이 더 들었습니다. 총액이 부담되지 않는다면 84㎡가 면적당으로는 싼 선택이고, 광주나 전북처럼 차이가 거의 없는 지역에서는 거래가 잦은 평형을 고르는 편이 낫습니다.",
    ] },
  },
  "mortgage-dsr-ltv-guide": { sources: [SITE.fsc, SITE.hf] },
  "contract-due-diligence": { sources: [SITE.iros, SITE.gov, SITE.law] },
  "new-town-gtx-checkpoint": { sources: [SITE.apply, SITE.eum] },
  "regional-infra-guide": { sources: [SITE.kapt, SITE.eum] },
  "first-time-homebuyer-checklist": {
    sources: [SITE.molit, SITE.iros, SITE.hf, SITE.wetax],
    section: { heading: DATA_HEADING, paragraphs: [
      "예산에 맞는 단지를 찾을 때는 준공연도를 넓게 잡아 보세요. 수도권에서 준공 5년 이하 아파트는 같은 시·군·구의 21~30년 된 아파트보다 면적당 68% 비쌌지만, 11~20년 된 아파트는 12.4% 비싼 데 그쳤습니다.",
      "신축을 고집하지 않으면 같은 동네에서 고를 수 있는 단지가 크게 늘어난다는 뜻입니다.",
    ] },
  },
  "redevelopment-contribution-guide": { sources: [SITE.cleanup, SITE.law] },
  "apt-supply-volume-market-guide": { sources: [SITE.rone, SITE.apply] },
  "jeonse-deposit-safety-guide": {
    sources: [SITE.hug, SITE.iros, SITE.law],
    section: { heading: DATA_HEADING, paragraphs: [
      "최근 1년의 거래를 가격대별로 나누면 매매가 3억 원 미만 아파트의 전세가율은 83.3%, 3억~6억 원은 71.4%, 15억 원 이상은 42.2%였습니다. 보증금이 적은 집이 더 안전할 것 같지만 매매가와의 차이는 오히려 더 좁았습니다.",
    ] },
  },
  "official-price-vs-market-price": {
    sources: [SITE.molit, SITE.price, SITE.rone],
    section: { heading: DATA_HEADING, paragraphs: [
      "실거래가도 하나의 숫자가 아닙니다. 같은 단지, 같은 면적이 같은 달에 팔린 3만 4,422번의 경우에서 최고가와 최저가는 중앙값 9.2% 차이 났고, 네 번 중 한 번은 15%를 넘었습니다.",
      "호가가 최근 실거래가보다 5% 높다고 해서 꼭 비싼 매물은 아니며, 반대로 유난히 낮은 실거래 한 건을 근거로 값을 깎기도 어렵습니다. 여러 건의 가운데 값을 기준으로 삼으세요.",
    ] },
  },
  "apartment-acquisition-tax-guide": { sources: [SITE.wetax, SITE.hometax, SITE.law] },
  "subscription-disqualification-mistakes": { sources: [SITE.apply, SITE.law] },
  "redevelopment-vs-reconstruction": { sources: [SITE.law, SITE.cleanup, SITE.eum] },
};

const REVISED = "2026-12-31";

/** 읽는 시간: 한국어 1분에 약 500자 */
function readMinutes(sections: InsightSection[]): number {
  const length = sections.reduce((sum, s) => sum + s.paragraphs.join("").length + (s.bullets ?? []).join("").length
    + (s.table ? s.table.rows.flat().join("").length : 0), 0);
  return Math.max(1, Math.round(length / 500));
}

/** 제목 정보에 본문, 실거래 분석 문단, 공식 확인처를 붙인다 */
export function withExtras(meta: GuideMeta): InsightArticle {
  const guide = GUIDES[meta.slug];
  if (!guide) throw new Error(`가이드 본문이 없습니다: ${meta.slug}`);
  const extra = EXTRAS[meta.slug];
  const sections = extra?.section ? [...guide.sections, extra.section] : guide.sections;
  return { ...meta, ...guide, sections, readMinutes: readMinutes(sections), updatedAt: REVISED, sources: extra?.sources };
}
