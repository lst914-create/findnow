// 대조 화면과 서버가 함께 쓰는 이름과 자료형 (저장소 코드를 불러오지 않는다)
import type {DecisionResult} from "./renewalManual";

export const ISSUE_KINDS={
  behind:"단계가 뒤처짐",
  ahead:"단계가 앞서감",
  nostage:"단계 확인 필요",
  missing:"공식 자료에 없음",
  match:"이름 비슷함",
  nolocation:"위치 없음",
} as const;
export type IssueKind=keyof typeof ISSUE_KINDS;
/** 비교 목록(재개발닷컴 공개 지역 목록의 구역 이름, 2026-12-16 저장분)과 원장을 맞춰 본 결과 */
export type Candidate={code:string;province:string;district:string;name:string;source:string;asOf:string;matches:string[];status:string;alternatives?:string[]};
export type Report={label:string;stage:string;date:string;link:string};
export type Brief={id:string;name:string;type:string;stage:string;address:string};
export type Issue={key:string;kind:IssueKind;sig:string;province:string;district:string;name:string;project?:Brief;reports?:Report[];suggest?:string;suggestFrom?:Report;reference?:{url:string;asOf:string};options?:Brief[]};
export const RESULT_LABEL:Record<DecisionResult,string>={ok:"우리 값이 맞음",fixed:"고침",linked:"기존 사업과 연결",added:"새로 추가",none:"사업 아님",hold:"나중에"};
