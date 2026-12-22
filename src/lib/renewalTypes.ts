export const renewalTypes = ["재개발","재건축","신속통합기획","모아타운","가로주택정비","소규모재건축","소규모재개발","자율주택정비","도심공공주택복합","주거환경개선","리모델링","지역주택"] as const;
export function renewalType(input=""){
  const s=input.replace(/\s/g,"");
  if(/소규모재건축/.test(s))return "소규모재건축";
  if(/소규모재개발/.test(s))return "소규모재개발";
  if(/도심공공주택복합|공공주택복합/.test(s))return "도심공공주택복합";
  if(/가로주택/.test(s))return "가로주택정비";
  if(/자율주택/.test(s))return "자율주택정비";
  if(/모아타운|모아통합기획/.test(s))return "모아타운";
  if(/신속통합기획|신통기획/.test(s))return "신속통합기획";
  if(/도시정비형|도시환경정비/.test(s))return "재개발";
  // 인천 재개발 후보지(후보지1차·2차)와 재정비촉진구역은 재개발 사업이다.
  if(/^후보지\d+차$|재정비촉진|촉진구역/.test(s))return "재개발";
  return renewalTypes.find(k=>s.includes(k))||"기타";
}
