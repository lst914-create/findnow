import "server-only";
import { createCipheriv, createECDH, createHmac, createPrivateKey, generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { getR2JsonObject, putR2JsonObject } from "@/lib/r2TransactionArchive";

// 브라우저 알림 보내기. 내용은 받는 브라우저만 풀 수 있게 암호화하고(RFC 8291), 보내는 사람은 서명으로 증명한다(RFC 8292).
export type PushSubscriptionInfo = { endpoint: string; keys: { p256dh: string; auth: string } };
export type PushMessage = { title: string; body: string; url: string; tag?: string };
type VapidKeys = { publicKey: string; privateJwk: { kty: string; crv: string; x: string; y: string; d: string } };

const VAPID_KEY = "customer-data/push/v1/vapid.json.gz";
/** 브라우저 회사의 알림 서버. 그 밖의 주소로는 보내지 않는다 (서버가 엉뚱한 곳에 접속하게 만드는 것을 막는다). */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^([a-z0-9-]+\.)*push\.services\.mozilla\.com$/, /^([a-z0-9-]+\.)*push\.apple\.com$/, /^([a-z0-9-]+\.)*notify\.windows\.com$/];

const hmac = (key: Buffer, ...parts: (Buffer | string)[]) => parts.reduce((mac, part) => mac.update(part), createHmac("sha256", key)).digest();
const b64 = (value: string) => Buffer.from(value, "base64url");

export function validSubscription(value: unknown): value is PushSubscriptionInfo {
  const sub = value as PushSubscriptionInfo | null;
  if (typeof sub?.endpoint !== "string" || sub.endpoint.length > 1000 || typeof sub.keys?.p256dh !== "string" || typeof sub.keys?.auth !== "string") return false;
  try {
    const url = new URL(sub.endpoint);
    if (url.protocol !== "https:" || url.port || !PUSH_HOSTS.some((host) => host.test(url.hostname))) return false;
  } catch { return false; }
  const key = b64(sub.keys.p256dh);
  return key.length === 65 && key[0] === 4 && b64(sub.keys.auth).length === 16;
}

let keysCache: VapidKeys | null = null;
/** 보내는 사람 키. 처음 한 번 만들어 비공개 저장소에 두고 계속 쓴다. 바뀌면 이미 켠 알림이 모두 끊긴다. */
export async function vapidKeys(): Promise<VapidKeys> {
  if (keysCache) return keysCache;
  const saved = await getR2JsonObject<VapidKeys | null>(VAPID_KEY, null);
  if (saved) return (keysCache = saved);
  const jwk = generateKeyPairSync("ec", { namedCurve: "prime256v1" }).privateKey.export({ format: "jwk" }) as VapidKeys["privateJwk"];
  await putR2JsonObject(VAPID_KEY, { publicKey: Buffer.concat([Buffer.from([4]), b64(jwk.x), b64(jwk.y)]).toString("base64url"), privateJwk: jwk });
  // 동시에 두 곳에서 만들었을 수 있으니, 저장소에 남은 것을 다시 읽어 쓴다
  return (keysCache = (await getR2JsonObject<VapidKeys | null>(VAPID_KEY, null)) as VapidKeys);
}

/** salt와 보내는 쪽 임시 키는 시험할 때만 넘긴다. */
export function encryptPush(text: string, keys: PushSubscriptionInfo["keys"], salt = randomBytes(16), senderPrivate?: Buffer): Buffer {
  const receiver = b64(keys.p256dh), ecdh = createECDH("prime256v1");
  if (senderPrivate) ecdh.setPrivateKey(senderPrivate); else ecdh.generateKeys();
  const sender = ecdh.getPublicKey();
  const ikm = hmac(hmac(b64(keys.auth), ecdh.computeSecret(receiver)), "WebPush: info\0", receiver, sender, Buffer.from([1]));
  const prk = hmac(salt, ikm);
  const key = hmac(prk, "Content-Encoding: aes128gcm\0", Buffer.from([1])).subarray(0, 16);
  const nonce = hmac(prk, "Content-Encoding: nonce\0", Buffer.from([1])).subarray(0, 12);
  const cipher = createCipheriv("aes-128-gcm", key, nonce);
  const body = Buffer.concat([cipher.update(Buffer.concat([Buffer.from(text, "utf8"), Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]);
  const size = Buffer.alloc(4);
  size.writeUInt32BE(4096);
  return Buffer.concat([salt, size, Buffer.from([sender.length]), sender, body]);
}

function vapidHeader(endpoint: string, vapid: VapidKeys) {
  const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const unsigned = `${part({ typ: "JWT", alg: "ES256" })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: "https://findnow.co.kr" })}`;
  const key = createPrivateKey({ key: vapid.privateJwk, format: "jwk" });
  return `vapid t=${unsigned}.${sign("sha256", Buffer.from(unsigned), { key, dsaEncoding: "ieee-p1363" }).toString("base64url")}, k=${vapid.publicKey}`;
}

/** sent: 보냄, gone: 이용자가 알림을 껐거나 브라우저를 지움(다시 보내지 않는다), failed: 잠시 안 됨 */
export async function sendPush(sub: PushSubscriptionInfo, message: PushMessage): Promise<"sent" | "gone" | "failed"> {
  if (!validSubscription(sub)) return "gone";
  try {
    const response = await fetch(sub.endpoint, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(10_000),
      headers: { Authorization: vapidHeader(sub.endpoint, await vapidKeys()), "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: "43200", Urgency: "normal" },
      body: new Uint8Array(encryptPush(JSON.stringify(message), sub.keys)),
    });
    if (response.ok) return "sent";
    if (response.status === 404 || response.status === 410) return "gone";
    console.error("[push] 보내지 못함", new URL(sub.endpoint).hostname, response.status);
  } catch (error) {
    console.error("[push] 보내지 못함", error instanceof Error ? error.message : error);
  }
  return "failed";
}
