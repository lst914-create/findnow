/**
 * 검색 품질 점검: 단지 이름을 그대로 적었을 때 그 단지가 첫 번째로 나오는지 확인한다.
 * 실행: npm run check:search   (틀리면 종료 코드 1)
 */
import { APARTMENTS_DATA } from "../src/lib/apartments";
import { suggestApartments, squashName } from "../src/lib/aptNameMatch";
import { isClosedSubscription } from "../src/lib/searchFormat";
import { executeUnifiedSearch as search } from "../src/lib/unifiedSearch";

const executeUnifiedSearch = (query: string) => search(query, APARTMENTS_DATA);

// [검색어, 첫 번째 단지 이름에 들어갈 말, 지역]
const NAMED: [string, string, string][] = [
  ["잠실엘스", "잠실엘스", "서울 송파구"],
  ["동탄역롯데캐슬", "동탄역 롯데캐슬", "경기 화성"],
  ["해운대아이파크", "해운대아이파크", "부산 해운대구"],
  ["은마아파트", "은마", "서울 강남구"],
  ["힐스테이트 고덕", "힐스테이트 고덕", "경기 평택시"],
  ["광교푸르지오월드마크", "광교푸르지오월드마크", "경기 수원"],
  ["수성SK리더스뷰", "수성SK리더스뷰", "대구 수성구"],
  ["세종자이e편한세상", "세종자이e편한세상", "세종"],
  ["송도더샵퍼스트파크", "송도더샵퍼스트파크", "인천 연수구"],
  ["둔산자이아이파크", "둔산자이아이파크", "대전 서구"],
  ["분당파크뷰", "분당파크뷰", "경기 성남"],
  ["마포래미안푸르지오", "마포래미안푸르지오", "서울 마포구"],
  ["울산문수로아이파크", "문수로아이파크", "울산 남구"],
  ["전주에코시티데시앙", "에코시티데시앙", "전북 전주"],
  ["킨텍스원시티", "킨텍스원시티", "경기 고양"],
  ["천안불당지웰더샵", "불당지웰더샵", "충남 천안"],
  // 표기만 다른 검색어
  ["잠실 엘스 아파트", "잠실엘스", "서울 송파구"],
  ["수성 에스케이리더스뷰", "수성SK리더스뷰", "대구 수성구"],
  ["세종자이이편한세상", "세종자이e편한세상", "세종"],
  ["대치 은마", "은마", "서울 강남구"],
  ["잠실주공5단지", "잠실5단지", "서울 송파구"],
  ["목동신시가지7단지", "목동7단지", "서울 양천구"],
  ["목동 신시가지 아파트 8단지", "목동8단지", "서울 양천구"],
  ["목동신시가지2단지", "목동2단지", "서울 양천구"],
  ["월배아이파크", "월배1차 아이파크", "대구"],
  ["동탄호수공원자이", "동탄호수공원자연앤자이", "경기 화성"],
  ["힐스테이트대구범어", "힐스테이트 범어", "대구 수성구"],
  ["도안아이파크시티", "대전아이파크시티", "대전 유성구"],
  ["전주혁신도시대방디엠시티", "혁신대방디엠시티", "전북"],
  ["명지국제신도시대방노블랜드", "명지대방노블랜드", "부산 강서구"],
  ["강릉유천호반베르디움", "호반베르디움", "강원 강릉"],
  ["운암자이포레나퍼스티체", "운암자이포레나퍼스티체", "광주 북구"],
  ["해운대자이", "해운대자이", "부산 해운대구"],
  ["수성롯데캐슬더퍼스트", "대구수성롯데캐슬더퍼스트", "대구 수성구"],
  ["신시가지7단지", "목동7단지", "서울 양천구"],
  ["목동신시가지", "목동1단지", "서울 양천구"],
  ["목동 신시가지 아파트", "목동1단지", "서울 양천구"],
  ["도곡타워팰리스", "타워팰리스1차", "서울 강남구"],
  ["타워팰리스", "타워팰리스1차", "서울 강남구"],
  ["해운대엘시티", "해운대LCT더샵", "부산 해운대구"],
  ["엘시티", "해운대LCT더샵", "부산 해운대구"],
  ["춘천센트럴타워푸르지오", "센트럴타워푸르지오", "강원 춘천시"],
  ["광교호반베르디움", "광교호반베르디움", "경기 수원"],
  ["순천신대중흥S클래스", "신대중흥S클래스", "전남 순천시"],
  ["마래푸", "마포래미안푸르지오", "서울 마포구"],
];
// [검색어, 결과가 모두 이 지역이어야 함] 단지 이름이 아닌 검색이 망가지지 않았는지 본다
const AREAS: [string, string][] = [["경기도 양평 아파트", "경기 양평군"], ["해운대 84 대단지", "부산 해운대구"], ["다산역 아파트", "경기"], ["잠실역 근처 아파트", "서울"], ["부산 자이", "부산"]];

const quiet = console.error; console.error = () => {}; // 스크립트에서는 명소 API(상대 주소)를 부를 수 없다
let failed = 0;
const report = (ok: boolean, text: string) => { if (!ok) failed++; console.log(`${ok ? "OK  " : "FAIL"} ${text}`); };

for (const [query, name, region] of NAMED) {
  const r = await executeUnifiedSearch(query), first = r.apartments[0];
  const problems: string[] = [];
  if (!first || !squashName(first.name).includes(squashName(name)) || !first.region.startsWith(region)) problems.push("첫 결과가 다름");
  if (!r.complexIntent) problems.push("단지 검색으로 인식 못 함");
  if (r.regionalPlaces.length) problems.push("명소가 섞임");
  if (!r.center || r.center.lat !== first?.lat) problems.push("지도 중심이 다름");
  if (r.counts.total !== r.apartments.length + r.redevZones.length + r.subscriptions.length + r.regionalPlaces.length) problems.push("총건수 불일치");
  const sido = first?.region.split(" ")[0] || "";
  if (![...r.redevZones, ...r.subscriptions].every((x) => x.region.startsWith(sido) || x.address.startsWith(sido))) problems.push("다른 지역 재개발·청약");
  if (suggestApartments(query, APARTMENTS_DATA)[0]?.id !== first?.id) problems.push("자동완성 첫 줄이 다름");
  report(!problems.length, `${query} → ${first ? `${first.name} (${first.region})` : "없음"} | 아파트 ${r.counts.apt} 재개발 ${r.counts.redev} 청약 ${r.counts.subscription}(마감 ${r.subscriptions.filter(isClosedSubscription).length}) ${problems.join(", ")}`);
}
for (const [query, region] of AREAS) {
  const r = await executeUnifiedSearch(query);
  report(r.apartments.length > 0 && !r.complexIntent && r.apartments.every((a) => a.region.startsWith(region)), `${query} → ${r.apartments.length}곳, ${r.apartments[0]?.name} (${r.apartments[0]?.region})`);
}
console.error = quiet;
console.log(failed ? `\n${failed}건 실패` : "\n모두 통과");
process.exit(failed ? 1 : 0);
