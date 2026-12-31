import { getR2JsonObject, putR2JsonObject } from "./r2TransactionArchive";

export type ApartmentIdentityEvidence = {
  apartment_id: string;
  method: "apt_seq_registry" | "exact_name_dong_parcel" | "unique_name_dong" | "unique_legal_dong_parcel";
  confidence: "high" | "medium";
  source_record_id: string;
  apt_name_raw: string;
  umd_name: string;
  jibun_raw: string | null;
  build_year: number | null;
  first_seen_at: string;
  last_seen_at: string;
  observations: number;
};

export type ApartmentIdentityEntry =
  | { status: "matched"; apt_seq: string; evidence: ApartmentIdentityEvidence }
  | { status: "review"; apt_seq: string; candidate_apartment_ids: string[]; conflict_source_record_ids: string[]; updated_at: string };

export type ApartmentIdentityRegistry = {
  version: 1;
  lawd_code: string;
  updated_at: string;
  entries: Record<string, ApartmentIdentityEntry>;
};

export function normalizeOfficialAptSeq(value: unknown): string {
  return String(value || "").trim().replace(/\s+/g, "");
}

export async function getApartmentIdentityRegistry(lawdCode: string): Promise<ApartmentIdentityRegistry> {
  return getR2JsonObject<ApartmentIdentityRegistry>(
    `transactions/identity-registry/v1/${lawdCode}.json.gz`,
    { version: 1, lawd_code: lawdCode, updated_at: "", entries: {} },
  );
}

export async function saveApartmentIdentityRegistry(registry: ApartmentIdentityRegistry): Promise<void> {
  registry.updated_at = new Date().toISOString();
  await putR2JsonObject(`transactions/identity-registry/v1/${registry.lawd_code}.json.gz`, registry);
}

/** 연결 내용만 비교할 때 쓴다. 볼 때마다 바뀌는 시각·횟수는 뺀다. */
export function registryContent(registry: ApartmentIdentityRegistry): string {
  return JSON.stringify(registry.entries, (name, value) =>
    name === "last_seen_at" || name === "observations" || name === "updated_at" ? undefined : value);
}

/** Persist deterministic source-to-catalog links; conflicting source IDs are quarantined. */
export function learnApartmentIdentity(
  registry: ApartmentIdentityRegistry,
  input: {
    apt_seq: unknown;
    apartment_id: string;
    source_record_id: string;
    apt_name_raw: string;
    umd_name: string;
    jibun_raw?: string | null;
    build_year?: number | null;
    method: ApartmentIdentityEvidence["method"];
    confidence?: ApartmentIdentityEvidence["confidence"];
  },
): void {
  const aptSeq = normalizeOfficialAptSeq(input.apt_seq);
  if (!aptSeq || !input.apartment_id || !input.source_record_id) return;
  const now = new Date().toISOString();
  const existing = registry.entries[aptSeq];
  if (existing?.status === "review") {
    existing.candidate_apartment_ids = [...new Set([...existing.candidate_apartment_ids, input.apartment_id])].sort();
    existing.conflict_source_record_ids = [...new Set([...existing.conflict_source_record_ids, input.source_record_id])].slice(-50);
    existing.updated_at = now;
    return;
  }
  if (existing?.status === "matched" && existing.evidence.apartment_id !== input.apartment_id) {
    const incomingConfidence = input.confidence || "high";
    if (existing.evidence.confidence === "high" && incomingConfidence === "medium") return;
    if (!(existing.evidence.confidence === "medium" && incomingConfidence === "high")) {
      registry.entries[aptSeq] = {
        status: "review",
        apt_seq: aptSeq,
        candidate_apartment_ids: [...new Set([existing.evidence.apartment_id, input.apartment_id])].sort(),
        conflict_source_record_ids: [...new Set([existing.evidence.source_record_id, input.source_record_id])].slice(-50),
        updated_at: now,
      };
      return;
    }
  }
  const prior = existing?.status === "matched" ? existing.evidence : null;
  registry.entries[aptSeq] = {
    status: "matched",
    apt_seq: aptSeq,
    evidence: {
      apartment_id: input.apartment_id,
      method: prior?.confidence === "high" ? prior.method : input.method,
      confidence: prior?.confidence === "high" ? "high" : input.confidence || "high",
      source_record_id: prior?.source_record_id || input.source_record_id,
      apt_name_raw: prior?.apt_name_raw || input.apt_name_raw,
      umd_name: prior?.umd_name || input.umd_name,
      jibun_raw: prior?.jibun_raw || input.jibun_raw || null,
      build_year: prior?.build_year || input.build_year || null,
      first_seen_at: prior?.first_seen_at || now,
      last_seen_at: now,
      observations: (prior?.observations || 0) + 1,
    },
  };
}
