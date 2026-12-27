/**
 * 내 위치를 이 기기에 기억해, 접속할 때마다 위치 권한 창이 뜨지 않게 한다.
 * 권한 창은 브라우저가 띄우는 것이라 사이트가 끌 수는 없다. 대신
 * - 한 번 받은 위치는 30일 동안 저장해 바로 쓰고,
 * - 브라우저가 이미 '허용' 상태라고 알려 줄 때만 조용히 새로 고치며,
 * - 권한이 미정이거나 확인되지 않으면 자동 위치 조회를 하지 않는다.
 * 사용자가 🎯/내 위치 버튼을 누르면 그때는 다시 물어본다.
 */
type LatLng = { lat: number; lng: number };
const KEY = "findnow_geo_v1";

const TTL = 30 * 86400_000;

export function readSavedLocation(): LatLng | null {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "null") as (LatLng & { at: number }) | null;
    if (!raw || Date.now() - raw.at > TTL || !Number.isFinite(raw.lat) || !Number.isFinite(raw.lng)) return null;
    return { lat: raw.lat, lng: raw.lng };
  } catch { return null; }
}

export function saveLocation(pos: LatLng) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...pos, at: Date.now() })); } catch { /* 저장 못 해도 동작에는 지장 없음 */ }
}

function markLocationDenied() {
  try { localStorage.removeItem(KEY); } catch { /* 저장소 접근 제한 */ }
}

/** 권한 창 없이 위치를 받을 수 있는 상태인지 (Permissions API를 지원하지 않는 브라우저는 알 수 없음 → null) */
async function permissionState(): Promise<PermissionState | null> {
  try {
    const status = await navigator.permissions?.query({ name: "geolocation" as PermissionName });
    return status?.state ?? null;
  } catch { return null; }
}

/** 페이지가 열릴 때 자동으로 위치를 물어봐도 되는지 */
export async function shouldAutoLocate(): Promise<boolean> {
  if (typeof navigator === "undefined" || !navigator.geolocation) return false;
  return (await permissionState()) === "granted";
}

/** 위치를 받아 저장까지 한다. 차단하면 기억해 두고 null. */
export function locate(options: PositionOptions = { timeout: 8000, maximumAge: 300000 }): Promise<LatLng | null> {
  return new Promise((resolve) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => { const pos = { lat: p.coords.latitude, lng: p.coords.longitude }; saveLocation(pos); resolve(pos); },
      (error) => { if (error.code === error.PERMISSION_DENIED) markLocationDenied(); resolve(null); },
      options,
    );
  });
}
