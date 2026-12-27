const planningTypes: [RegExp, string][] = [
  [/구획정리|환지처분|환지예정지|환지계획/, "토지구획정리·환지"],
  [/아파트지구개발사업/, "아파트지구 개발사업자 지정"],
  [/도시개발구역/, "도시개발구역"],
  [/택지개발|주택지조성/, "택지개발·주택지 조성"],
  [/자동차(터미널|정류장|검사시설|관련시설|주차장|차고지)|유통업무설비.*자동차/, "교통·물류시설"],
  [/운동장|국민학교사업|도로신설/, "체육·학교·도로시설"],
  [/역세권청년주택|행복주택건설/, "청년·행복주택 공급"],
];

export function reviewPlanningNotice(title: string, content: string, code: string) {
  const name = title.replace(/\s/g, "");
  const text = name + content.replace(/\s/g, "");
  if (code === "11000NTC197412101326" && name.includes("북아현제2구역") &&
      ["북아현제2", "서빙고제1", "고척구역", "관리처분계획"].every(t => text.includes(t))) {
    return { reviewClass: "likely_redevelopment" as const,
      reviewReasons: ["서울시 1974-183호 북아현·서빙고·고척 관리처분계획 변경 이력. 복수 구역으로 현재 사업과 자동 연결 금지"] };
  }
  if (/재개발|재건축|정비사업|정비구역|정비계획|가로주택정비|주거환경개선|재정비촉진|관리처분|모아타운|소규모주택정비/.test(text)) return;
  if (text.includes("조합설립") && !text.includes("토지구획정리사업법")) return;
  const type = planningTypes.find(([pattern]) => pattern.test(name));
  if (type) return { reviewClass: "not_redevelopment" as const,
    reviewReasons: [type[1] + " 고시로 정비사업 근거 미확인"] };
}
