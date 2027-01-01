"use client";

import { getStoredUser, isRealAccount } from "@/lib/authStore";

// 이 브라우저의 알림 켜기·끄기. 켠 계정을 적어 두어, 브라우저가 알림 연결을 잃었을 때만 조용히 다시 잇는다.
const ON_KEY = "findnow_push_account_v1";
export type PushSupport = "ok" | "ios" | "inapp" | "blocked" | "none";

export function pushSupport(): PushSupport {
  const agent = navigator.userAgent;
  // 카카오톡·네이버·인스타그램 안에서 열린 화면은 알림을 받을 수 없다
  if (/KAKAOTALK|NAVER\(inapp|Instagram|FBAN|FBAV/i.test(agent)) return "inapp";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    // 아이패드는 맥으로 보이므로 손가락 입력이 되는지로 구분한다
    return /iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1) ? "ios" : "none";
  }
  return Notification.permission === "denied" ? "blocked" : "ok";
}

/** 앱 안에서 연 화면을 진짜 브라우저로 넘기는 주소. 넘길 방법이 없으면(아이폰의 네이버 앱 등) null */
export function externalBrowserUrl(): string | null {
  const agent = navigator.userAgent, target = pushPageUrl();
  if (/KAKAOTALK/i.test(agent)) return `kakaotalk://web/openExternal?url=${encodeURIComponent(target)}`;
  if (/Android/i.test(agent)) return `intent://${target.replace(/^https?:\/\//, "")}#Intent;scheme=https;package=com.android.chrome;end`;
  return null;
}

/** 지금 보던 화면에서 관심 단지 창이 바로 열리는 주소 */
export function pushPageUrl() {
  const url = new URL(window.location.href);
  url.searchParams.set("watch", "1");
  url.hash = "";
  return url.href;
}

const savedAccount = () => { try { return localStorage.getItem(ON_KEY); } catch { return null; } };
const saveAccount = (id: string | null) => { try { if (id) localStorage.setItem(ON_KEY, id); else localStorage.removeItem(ON_KEY); } catch { /* 저장소를 쓸 수 없는 브라우저 */ } };

export function isPushOn() {
  const user = getStoredUser();
  return Boolean(user && isRealAccount(user) && savedAccount() === user.id && "Notification" in window && Notification.permission === "granted");
}

const call = async (method: "GET" | "POST" | "DELETE", body?: unknown) => {
  const response = await fetch("/api/push", { method, cache: "no-store", credentials: "same-origin", ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
  const data = (await response.json().catch(() => ({}))) as { error?: string; publicKey?: string };
  if (!response.ok) throw new Error(data.error || "알림을 켜지 못했습니다. 잠시 뒤 다시 시도해 주세요.");
  return data;
};

const toBytes = (key: string) => Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), (char) => char.charCodeAt(0));

async function connect(accountId: string) {
  const { publicKey } = await call("GET");
  await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
  const registration = await navigator.serviceWorker.ready;
  const key = toBytes(publicKey || "");
  let sub = await registration.pushManager.getSubscription();
  const used = sub?.options.applicationServerKey ? new Uint8Array(sub.options.applicationServerKey) : null;
  if (sub && (!used || used.length !== key.length || used.some((byte, index) => byte !== key[index]))) { await sub.unsubscribe(); sub = null; }
  sub ||= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await call("POST", { subscription: sub.toJSON() });
  saveAccount(accountId);
}

/** 켜졌으면 null, 아니면 이용자에게 보여 줄 까닭 */
export async function enablePush(): Promise<string | null> {
  const user = getStoredUser();
  if (!user || !isRealAccount(user)) return "로그인한 뒤 켤 수 있습니다.";
  try {
    const permission = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
    if (permission === "denied") return "브라우저에서 알림이 차단되어 있습니다. 브라우저 설정에서 findnow.co.kr의 알림을 허용해 주세요.";
    if (permission !== "granted") return "알림을 허용해야 받을 수 있습니다.";
    await connect(user.id);
    return null;
  } catch (error) {
    return error instanceof Error && /[가-힣]/.test(error.message) ? error.message : "이 브라우저에서 알림을 켜지 못했습니다. 크롬이나 삼성 인터넷에서 다시 시도해 주세요.";
  }
}

/** 이 브라우저의 알림을 끈다. 로그아웃하기 전에도 부른다 (함께 쓰는 컴퓨터에 남의 알림이 오지 않게). */
export async function disablePush() {
  if (!savedAccount()) return;
  saveAccount(null);
  try {
    const sub = await (await navigator.serviceWorker?.getRegistration("/"))?.pushManager.getSubscription();
    if (!sub) return;
    await call("DELETE", { endpoint: sub.endpoint }).catch(() => undefined);
    await sub.unsubscribe();
  } catch { /* 연결이 이미 끊겼다 */ }
}

/** 켜 두었는데 브라우저가 연결을 잃었으면 다시 잇는다. */
export async function keepPushAlive() {
  const user = getStoredUser();
  if (!user || !isPushOn()) return;
  try {
    const registration = await navigator.serviceWorker.getRegistration("/");
    if (!registration || !(await registration.pushManager.getSubscription())) await connect(user.id);
  } catch { /* 다음 방문 때 다시 해 본다 */ }
}
