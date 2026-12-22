import type {RedevelopmentZone} from "./redevelopment";

export type StandardStage = RedevelopmentZone["status"];
const STANDARD: string[] = ["기본계획수립","정비구역지정","추진위원회승인","조합설립인가","건축심의","사업시행인가","관리처분인가","이주철거","착공","일반분양","준공"];

/**
 * 통합 원장(view.registry / ledger.projects)의 단계 표기는 출처마다 제각각이다
 * ("조합설립준비중", "기획완료", "대상지선정(추진중)", "착공 및 일반분양" …).
 * 지도 필터·상세 시트 타임라인·차트 표시선이 쓰는 표준 11단계로 맞춘다.
 * 사업이 끝났거나 멈춘 경우(해제·취소·중단)는 status 없이 closed로 돌려준다.
 */
const RULES: [RegExp, StandardStage | "closed"][] = [
  [/해제|취소|중단|보류/, "closed"],
  [/준공|이전고시|해산|청산|사용허가/, "준공"],
  [/분양|사전청약/, "일반분양"],
  [/착공/, "착공"],
  [/이주|철거/, "이주철거"],
  [/관리처분/, "관리처분인가"],
  [/사업시행(?!자지정)|사업승인|사업계획승인|실시계획/, "사업시행인가"],
  // 대상지·후보지 선정, 기획, 안전진단 등은 "(추진중)"이 붙어도 구역 지정 이전 단계다.
  [/대상지|후보지|기획|예정구역|사전|안전진단|자문/, "기본계획수립"],
  [/심의/, "건축심의"],
  // "조합설립인가 추진중", "조합설립준비중"처럼 아직 인가 전인 표기는 추진위 단계로 본다.
  [/추진중|준비중|추진위|모집|규약|창립총회|동의서|연번|번호부여/, "추진위원회승인"],
  [/조합설립|사업시행자지정|주민합의체|시공사/, "조합설립인가"],
  [/구역지정|정비구역|관리지역|지구지정/, "정비구역지정"],
];

export function normalizeRenewalStage(raw = ""): {status: StandardStage | null; closed: boolean} {
  const s = raw.replace(/\s/g, "");
  if (!s) return {status: null, closed: false};
  if (STANDARD.includes(s)) return {status: s as StandardStage, closed: false};
  for (const [pattern, stage] of RULES) {
    if (pattern.test(s)) return stage === "closed" ? {status: null, closed: true} : {status: stage, closed: false};
  }
  // 예정구역·기획완료·대상지선정·후보지·안전진단·사전자문·열람공고 등 구역 지정 이전 단계
  return {status: "기본계획수립", closed: false};
}
