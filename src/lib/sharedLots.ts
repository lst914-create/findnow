/**
 * 재건축·택지지구에서 여러 단지의 거래가 한 지번으로 신고되어 한 단지의 보관 파일에 모여 있는 곳.
 * 보관 파일의 단지 id → [신고된 단지명(띄어쓰기 제거), 실제 단지 id]. 여기 없는 이름은 보관 파일의 단지 거래로 둔다.
 */
const SHARED_LOTS: Record<string, [RegExp, string][]> = {
  // 운암주공3단지 재건축: 1·2·3단지 입주권이 모두 운암동 252로 신고됨
  "kapt-A10020165": [[/퍼스티체2단지$/, "kapt-A10020163"], [/퍼스티체3단지$/, "kapt-A10020164"]],
  "kapt-A10020263": [[/파크레인2단지$/, "kapt-A10020111"]],
  "kapt-A10020552": [[/퍼스트월드1단지$/, "kapt-A10020509"], [/퍼스트월드2단지$/, "kapt-A10020501"]],
  "kapt-A10024354": [[/^새나루마을9단지/, "kapt-A10024041"]],
};

const ARCHIVES: Record<string, string[]> = {};
for (const [archive, rules] of Object.entries(SHARED_LOTS)) {
  for (const [, owner] of rules) (ARCHIVES[owner] ||= []).push(archive);
}

/** 이 단지의 거래가 섞여 있는 다른 단지의 보관 파일 */
export const sharedArchivesOf = (id: string): string[] => ARCHIVES[id] || [];
export const SHARED_LOT_OWNERS = Object.keys(ARCHIVES);

/** 보관 파일에 든 거래의 실제 단지. 따로 정한 것이 없으면 null */
export function sharedLotOwner(archive: string, aptName: unknown): string | null {
  const rules = SHARED_LOTS[archive];
  if (!rules) return null;
  const name = String(aptName || "").replace(/\s/g, "");
  return rules.find(([pattern]) => pattern.test(name))?.[1] || null;
}

/**
 * 같은 지번의 옛 아파트를 헐고 새로 지은 단지 → 새 건물의 건축연도.
 * 이보다 먼저 지은 건물로 신고된 거래는 철거된 옛 아파트의 거래다.
 */
const REBUILT: Record<string, number> = {
  "kapt-A10020165": 2026, // 주공3(1984)
  "kapt-A10020230": 2025, // 미성(1980) → 잠실르엘
  "kapt-A10020260": 2026, // 저층주공11(1985) → 철산 자이브리에르
  "kapt-A10020621": 2025, // 목화(1979) → 포레나 부산덕천3차
  "kapt-A10023547": 2022, // 개포동 688(1983) → 개포상록스타힐스
};

export const isDemolishedBuilding = (id: unknown, buildYear: unknown): boolean =>
  Number(buildYear) > 0 && Number(buildYear) < (REBUILT[String(id || "")] || 0) - 5;
