const plain = (v: string) => v.replace(/\s+/g, "");
/** 2026년 7월 인천 서구가 나뉘며 검단구가 된 동. 옛 이름 "인천 서구"로 남은 단지를 새 구에 맞춘다. */
const GEOMDAN = /^(마전|당하|원당|불로|대곡|왕길|오류|금곡)동/;

/** 구가 생기기 전 이름("화성시")이나 옛 이름("화성시 남양구")으로 남은 단지의 지금 구 */
function hwaseongGu(apt: { region: string; district: string }): string {
  if (!/^경기 화성시( (남양|봉담)구)?$/.test(apt.region)) return apt.region;
  if (/^(봉담|매송|비봉|정남|기안동)/.test(apt.district)) return "경기 화성효행구";
  if (/^(진안|병점|반월|반정|기산|능|안녕|송산|화산|황계|배양)동/.test(apt.district)) return "경기 화성병점구";
  return "경기 화성만세구";
}

/**
 * 시·도 / 시·군·구 선택 칸의 값("경기 고양덕양구")에 단지가 들어가는지.
 * 단지 자료에는 같은 곳이 "경기 고양시 덕양구"로도 적혀 있어 두 표기를 모두 본다.
 */
export function inPickedRegion(apt: { region: string; district: string }, picked: string): boolean {
  if (picked.startsWith("세종")) return apt.region.startsWith("세종");
  const want = plain(picked);
  if (apt.region === "인천 서구" && /^인천(서해|검단)구$/.test(want)) return GEOMDAN.test(apt.district) === want.endsWith("검단구");
  const region = hwaseongGu(apt);
  return plain(region).startsWith(want) || plain(region.replace(/시 (?=\S+구$)/, "")).startsWith(want);
}
