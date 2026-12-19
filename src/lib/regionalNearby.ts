/**
 * 지역정보 "근처 보기" 공용 도우미 (브라우저·서버 공용, 외부 호출 없음).
 * - 두 좌표 사이 거리, 거리 표시
 * - 관광공사 음식점 영업시간 글("11:00~21:00 (브레이크 15:00~17:00)")로 지금 영업 중인지 판단
 */

export type LatLng = { lat: number; lng: number };

export function distanceMeters(a: LatLng, b: LatLng): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

export function formatDistance(m: number): string {
  if (!Number.isFinite(m)) return "";
  return m < 1000 ? `${Math.round(m / 10) * 10}m` : `${(m / 1000).toFixed(m < 10000 ? 1 : 0)}km`;
}

/** 걸어서 걸리는 시간 (분당 약 67m) */
export const walkMinutes = (m: number) => Math.max(1, Math.round(m / 67));

export type OpenState = { state: "open" | "closed" | "unknown"; label: string };

const DAYS = ["일", "월", "화", "수", "목", "금", "토"];

function toMinutes(h: string, m: string) {
  return Number(h) * 60 + Number(m || 0);
}

/**
 * 영업시간 글에서 첫 "시:분~시:분" 구간을 읽어 지금(한국 시간) 영업 중인지 본다.
 * 휴무일 글에 오늘 요일(예: "매주 월요일")이 있으면 휴무. 읽을 수 없으면 unknown.
 */
export function openStateNow(openTime?: string, restDate?: string, now = new Date()): OpenState {
  const kst = new Date(now.getTime() + (now.getTimezoneOffset() + 540) * 60000);
  const today = DAYS[kst.getDay()];
  const rest = String(restDate || "").replace(/\s/g, "");
  if (rest && !/연중무휴|없음|무휴/.test(rest) && new RegExp(`${today}(요일)?`).test(rest) && !/공휴일만|명절만/.test(rest)) {
    return { state: "closed", label: `오늘(${today}) 휴무` };
  }
  const text = String(openTime || "").replace(/\s/g, "").replace(/[：]/g, ":");
  if (/24시간/.test(text)) return { state: "open", label: "24시간 영업" };
  const range = text.match(/(\d{1,2}):?(\d{2})?[~\-–](\d{1,2}):?(\d{2})?/);
  if (!range) return { state: "unknown", label: "" };
  const start = toMinutes(range[1], range[2] || "0");
  let end = toMinutes(range[3], range[4] || "0");
  if (end <= start) end += 24 * 60; // 자정을 넘기는 영업
  const nowMin = kst.getHours() * 60 + kst.getMinutes();
  const inRange = (t: number) => t >= start && t < end;
  // 브레이크 타임 (예: 브레이크타임15:00~17:00)
  const brk = text.match(/(?:브레이크|준비시간|휴게시간|break)[^0-9]*(\d{1,2}):(\d{2})[~\-–](\d{1,2}):(\d{2})/i);
  if (brk) {
    const bs = toMinutes(brk[1], brk[2]);
    const be = toMinutes(brk[3], brk[4]);
    if (nowMin >= bs && nowMin < be) return { state: "closed", label: "브레이크 타임" };
  }
  return inRange(nowMin) || inRange(nowMin + 24 * 60)
    ? { state: "open", label: "영업 중" }
    : { state: "closed", label: nowMin < start ? "영업 전" : "영업 종료" };
}
