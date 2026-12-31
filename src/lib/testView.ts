// 테스트 계정으로 로그인한 브라우저에서만, 테스트로 올린 매물·쿠폰을 함께 불러온다.
// 주소에 test=1을 붙여 모두가 함께 쓰는 캐시와 나누고, 실제 권한은 서버가 로그인으로 다시 확인한다.
const KEY = "findnow_test_view";

export function setTestView(on: boolean) {
  try { if (on) localStorage.setItem(KEY, "1"); else localStorage.removeItem(KEY); } catch { /* 저장이 막힌 브라우저 */ }
}

export function withTestView(url: string) {
  try { if (localStorage.getItem(KEY) === "1") return `${url}${url.includes("?") ? "&" : "?"}test=1`; } catch { /* 저장이 막힌 브라우저 */ }
  return url;
}
