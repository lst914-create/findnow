import { createHash } from "node:crypto";
import { getR2JsonObject, isR2TransactionArchiveConfigured, listR2TransactionObjectKeys, putR2JsonObject } from "@/lib/r2TransactionArchive";

export const PARTNER_ROOT = "customer-data/partners/v1";
export type PartnerProfile = {
  id: string; role: "realtor" | "business"; display_name: string; owner_name: string; email: string; phone: string; region: string;
  address: string | null; category: string | null; license_number: string | null; business_number: string | null; tagline: string;
  manager_secret_hash: string; public_contact: boolean; status: "pending" | "approved" | "rejected" | "suspended";
  membership_status: "inactive" | "active" | "expired"; verified: boolean; reviewed_at: string | null; created_at: string; updated_at: string;
};
export type PartnerPost = {
  id: string; partner_id: string; kind: "listing" | "coupon" | "event"; title: string; body: string; region: string;
  renewal_id?: string | null;
  apartment_id: string | null; price_text: string | null; contact_url: string | null; status: "pending" | "approved" | "rejected" | "archived";
  created_at: string; updated_at: string;
};
export type PartnerEvent = { id: string; partner_id: string; post_id: string | null; event_type: "view" | "click" | "lead"; occurred_at: string };

export function partnerStoreConfigured() { return isR2TransactionArchiveConfigured(); }
export function hashPartnerSecret(secret: string) { return createHash("sha256").update(secret).digest("hex"); }
const profileKey = (id: string) => `${PARTNER_ROOT}/profiles/${id}.json.gz`;
const postKey = (id: string) => `${PARTNER_ROOT}/posts/${id}.json.gz`;
const eventKey = (event: PartnerEvent) => `${PARTNER_ROOT}/events/${event.occurred_at.slice(0, 10)}/${event.id}.json.gz`;

export async function getPartnerProfile(id: string) { return getR2JsonObject<PartnerProfile | null>(profileKey(id), null); }
export async function savePartnerProfile(profile: PartnerProfile) { await putR2JsonObject(profileKey(profile.id), profile); }
export async function getPartnerPost(id: string) { return getR2JsonObject<PartnerPost | null>(postKey(id), null); }
export async function savePartnerPost(post: PartnerPost) { await putR2JsonObject(postKey(post.id), post); }
export async function savePartnerEvent(event: PartnerEvent) { await putR2JsonObject(eventKey(event), event); }

async function listObjects<T>(prefix: string): Promise<T[]> {
  const keys = await listR2TransactionObjectKeys(prefix);
  const objects = await Promise.all(keys.map((key) => getR2JsonObject<T | null>(key, null)));
  return objects.filter((row) => row !== null) as T[];
}
export function listPartnerProfiles() { return listObjects<PartnerProfile>(`${PARTNER_ROOT}/profiles/`); }
export function listPartnerPosts() { return listObjects<PartnerPost>(`${PARTNER_ROOT}/posts/`); }
export async function listPartnerEventsSince(days: number) {
  const results: PartnerEvent[] = [];
  for (let offset = 0; offset < days; offset++) {
    const day = new Date(Date.now() - offset * 86400000).toISOString().slice(0, 10);
    results.push(...await listObjects<PartnerEvent>(`${PARTNER_ROOT}/events/${day}/`));
  }
  return results;
}
export function safePartnerProfile(profile: PartnerProfile) {
  const { manager_secret_hash: _secret, email: _email, license_number: _license, business_number: _businessNumber, ...safe } = profile;
  return safe;
}
export function safePartnerOwnerProfile(profile: PartnerProfile) {
  const { manager_secret_hash: _secret, ...safe } = profile;
  return safe;
}
export function safePartnerAdminProfile(profile: PartnerProfile) {
  const { manager_secret_hash: _secret, ...safe } = profile;
  return safe;
}
