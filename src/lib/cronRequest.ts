/** 예약 실행만 받는다. 로봇이나 방문자가 수집 주소를 열어 API 호출과 저장이 되풀이되는 것을 막는다. */
export function isCronRequest(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") === `Bearer ${secret}`) return true;
  return Boolean(request.headers.get("user-agent")?.includes("vercel-cron"));
}
