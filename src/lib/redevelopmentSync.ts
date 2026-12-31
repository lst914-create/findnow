import type { RedevelopmentZone } from "./redevelopment";

// 지자체 고시 제목/본문에서 정비사업 진행단계(status) 추출 정규식
const STATUS_EXTRACTION_RULES: { status: RedevelopmentZone["status"]; patterns: RegExp[] }[] = [
  {
    status: "준공",
    patterns: [/준공인가/, /준공검사/, /준공고시/],
  },
  {
    status: "착공",
    patterns: [/착공신고/, /착공고시/, /공사착공/],
  },
  {
    status: "이주철거",
    patterns: [/관리처분인가\s*완료/, /이주개시/, /철거공사/, /주민이주/],
  },
  {
    status: "관리처분인가",
    patterns: [/관리처분계획\s*인가/, /관리처분인가/, /관리처분계획변경인가/],
  },
  {
    status: "사업시행인가",
    patterns: [/사업시행계획\s*인가/, /사업시행인가/, /사업시행계획변경인가/],
  },
  {
    status: "건축심의",
    patterns: [/건축심의\s*통과/, /건축심의\s*완료/, /건축위원회\s*심의/],
  },
  {
    status: "조합설립인가",
    patterns: [/조합설립\s*인가/, /조합설립인가/, /조합변경인가/],
  },
  {
    status: "추진위원회승인",
    patterns: [/추진위원회\s*승인/, /추진위승인/],
  },
  {
    status: "정비구역지정",
    patterns: [/정비구역\s*지정/, /정비계획\s*결정/, /정비구역지정\s*및\s*정비계획/],
  },
];

/**
 * 지자체 고시문 텍스트로부터 정비사업 진행단계 추출
 */
export function extractStatusFromNotice(text: string): RedevelopmentZone["status"] | null {
  for (const rule of STATUS_EXTRACTION_RULES) {
    for (const pattern of rule.patterns) {
      if (pattern.test(text)) {
        return rule.status;
      }
    }
  }
  return null;
}

/**
 * 고시문 제목에서 구역명 추출
 * 예: "봉천제4-1-2구역 주택재개발 정비계획 변경 및 지형도면 정정 고시" -> "봉천4-1-2"
 */
export function extractZoneNameFromTitle(title: string): string | null {
  const match = title.match(/([가-힣0-9·\-]+(?:구역|지구|마을|동))/);
  if (match) {
    return match[1].replace(/제(\d+)/g, "$1"); // 봉천제4-1-2 -> 봉천4-1-2
  }
  return null;
}
