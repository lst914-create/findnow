import * as fs from "node:fs";
import * as path from "node:path";
import masterApartments from "../src/lib/apartments-master.json";
import apartmentOverrides from "../src/lib/apartment-overrides.json";
import apartmentIdAliases from "../src/lib/apartment-id-aliases.json";
import { matchesApartmentTransactionName, matchesApartmentTransactionParcel } from "../src/lib/apartmentTransactionAliases";
import { LAWD_CODES } from "../src/lib/publicDataApi";
import {
  getApartmentIdentityRegistry,
  normalizeOfficialAptSeq,
  saveApartmentIdentityRegistry,
  type ApartmentIdentityRegistry,
} from "../src/lib/apartmentIdentityRegistry";
import {
  assertR2TransactionArchiveConfigured,
  getApartmentTransactionsFromR2,
  listR2TransactionObjectKeys,
} from "../src/lib/r2TransactionArchive";

type Apartment = {
  id: string; name: string; region?: string; district?: string; umd_nm?: string;
  jibun?: string; sgg_cd?: string; bjd_code?: string;
};
type Row = Record<string, unknown>;
type Evidence = { apartmentId: string; row: Row; sourceRecordId: string };
type SequenceEvidence = { sample: Evidence; candidateIds: Set<string>; sourceIds: Set<string> };

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const match = line.trim().match(/^([^#=]+)=(.*)$/);
    if (match && !process.env[match[1].trim()]) process.env[match[1].trim()] = match[2].trim();
  }
}

function normalize(value: unknown) {
  return String(value || "").normalize("NFKC").replace(/[\s()（）]/g, "");
}

function normalizeParcel(value: unknown) {
  let raw = String(value || "").trim().replace(/\s+/g, "");
  if (!raw) return "";
  const mountain = raw.startsWith("산");
  if (mountain) raw = raw.slice(1);
  const [mainRaw = "", subRaw = "0"] = raw.split("-");
  const main = Number.parseInt(mainRaw, 10);
  if (!Number.isFinite(main)) return "";
  const sub = Number.parseInt(subRaw, 10) || 0;
  return `${mountain ? "산" : ""}${main}${sub ? `-${sub}` : ""}`;
}

function canonicalId(id: string, aliases: Record<string, string>) {
  let current = id;
  const seen = new Set<string>();
  while (aliases[current] && !seen.has(current)) { seen.add(current); current = aliases[current]; }
  return current;
}

function matchesLegalDong(source: unknown, apartment: Apartment) {
  const sourceDong = normalize(source);
  const catalogDongs = [apartment.umd_nm, apartment.district].map(normalize).filter(Boolean);
  return !!sourceDong && catalogDongs.some((dong) =>
    dong === sourceDong || dong.endsWith(sourceDong) || sourceDong.endsWith(dong),
  );
}

function strongMatch(row: Row, archivedId: string, candidates: Apartment[], aliases: Record<string, string>) {
  const name = String(row.apt_name_raw || "").trim();
  const parcel = normalizeParcel(row.jibun_raw);
  if (!name || !parcel || !normalize(row.umd_name)) return null;
  const matchedIds = new Set(candidates.filter((apartment) => {
    const sameParcel = normalizeParcel(apartment.jibun) === parcel
      || matchesApartmentTransactionParcel(row.jibun_raw, apartment);
    return sameParcel && matchesLegalDong(row.umd_name, apartment)
      && matchesApartmentTransactionName(name, apartment);
  }).map((apartment) => apartment.id));
  if (matchedIds.size !== 1) return null;
  const [id] = matchedIds;
  return canonicalId(id, aliases) === canonicalId(archivedId, aliases) ? id : null;
}

function sourceId(row: Row) { return String(row.source_record_id || row.id || "").trim(); }

function mergeEvidence(registry: ApartmentIdentityRegistry, aptSeq: string, found: SequenceEvidence) {
  const now = new Date().toISOString();
  const candidates = [...found.candidateIds].sort();
  const sourceIds = [...found.sourceIds].sort();
  const existing = registry.entries[aptSeq];

  if (candidates.length > 1) {
    const existingCandidates = existing?.status === "matched"
      ? [existing.evidence.apartment_id]
      : existing?.status === "review" ? existing.candidate_apartment_ids : [];
    const allCandidates = [...new Set([...existingCandidates, ...candidates])].sort();
    const priorSources = existing?.status === "matched"
      ? [existing.evidence.source_record_id]
      : existing?.status === "review" ? existing.conflict_source_record_ids : [];
    const allSources = [...new Set([...priorSources, ...sourceIds])].slice(-50);
    const unchanged = existing?.status === "review"
      && allCandidates.join("\n") === existing.candidate_apartment_ids.join("\n")
      && allSources.join("\n") === existing.conflict_source_record_ids.join("\n");
    if (!unchanged) registry.entries[aptSeq] = {
      status: "review", apt_seq: aptSeq, candidate_apartment_ids: allCandidates,
      conflict_source_record_ids: allSources, updated_at: now,
    };
    return;
  }

  if (existing?.status === "review") {
    const nextCandidates = [...new Set([...existing.candidate_apartment_ids, ...candidates])].sort();
    const nextSources = [...new Set([...existing.conflict_source_record_ids, ...sourceIds])].slice(-50);
    if (nextCandidates.join("\n") !== existing.candidate_apartment_ids.join("\n")
      || nextSources.join("\n") !== existing.conflict_source_record_ids.join("\n")) {
      existing.candidate_apartment_ids = nextCandidates;
      existing.conflict_source_record_ids = nextSources;
      existing.updated_at = now;
    }
    return;
  }
  if (existing?.status === "matched" && candidates.some((id) => id !== existing.evidence.apartment_id)) {
    registry.entries[aptSeq] = {
      status: "review", apt_seq: aptSeq,
      candidate_apartment_ids: [...new Set([existing.evidence.apartment_id, ...candidates])].sort(),
      conflict_source_record_ids: [...new Set([existing.evidence.source_record_id, ...sourceIds])].slice(-50),
      updated_at: now,
    };
    return;
  }

  const [apartmentId] = candidates;
  if (!apartmentId) return;
  const prior = existing?.status === "matched" ? existing.evidence : null;
  if (prior && prior.observations >= sourceIds.length) return;
  const row = found.sample.row;
  registry.entries[aptSeq] = {
    status: "matched", apt_seq: aptSeq,
    evidence: {
      apartment_id: apartmentId,
      method: "exact_name_dong_parcel",
      confidence: "high",
      source_record_id: prior?.source_record_id || found.sample.sourceRecordId,
      apt_name_raw: prior?.apt_name_raw || String(row.apt_name_raw || ""),
      umd_name: prior?.umd_name || String(row.umd_name || ""),
      jibun_raw: prior?.jibun_raw || (row.jibun_raw ? String(row.jibun_raw) : null),
      build_year: prior?.build_year || (Number(row.build_year || 0) || null),
      first_seen_at: prior?.first_seen_at || now,
      last_seen_at: now,
      observations: Math.max(prior?.observations || 0, sourceIds.length),
    },
  };
}

async function runLimited<T>(items: T[], concurrency: number, task: (item: T) => Promise<void>) {
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (cursor < items.length) await task(items[cursor++]);
  }));
}

async function main() {
  loadEnvLocal();
  assertR2TransactionArchiveConfigured();
  const aliases = apartmentIdAliases as Record<string, string>;
  const catalog = [...masterApartments as Apartment[], ...apartmentOverrides as Apartment[]]
    .filter((apartment) => !aliases[apartment.id]);
  const codes = [...new Set(LAWD_CODES.map(({ code }) => code))];
  const candidatesByCode = new Map(codes.map((code) => [code, catalog.filter((apartment) =>
    apartment.sgg_cd === code || String(apartment.bjd_code || "").startsWith(code)
      || apartment.region === LAWD_CODES.find((item) => item.code === code)?.region,
  )]));
  const codeByApartment = new Map(catalog.map((apartment) => [
    apartment.id,
    apartment.sgg_cd || String(apartment.bjd_code || "").slice(0, 5),
  ]));

  const keys = await listR2TransactionObjectKeys("transactions/apartments/");
  const targets = keys.flatMap((key) => {
    const parts = key.split("/");
    const year = Number(parts[3]?.slice(0, 4));
    if (parts.length !== 4 || !parts[3]?.endsWith(".json.gz") || year < 2022 || year > 2026) return [];
    const archivedId = parts[2];
    const canonical = canonicalId(archivedId, aliases);
    const code = codeByApartment.get(canonical) || codeByApartment.get(archivedId);
    return code && candidatesByCode.has(code) ? [{ archivedId, year, code }] : [];
  });
  console.log(`R2 연결 거래 객체 ${keys.length.toLocaleString()}개 · 2022–2026 대상 ${targets.length.toLocaleString()}개 · 전국 ${codes.length}개 시군구`);

  const registries = new Map<string, ApartmentIdentityRegistry>();
  await runLimited(codes, 12, async (code) => {
    registries.set(code, await getApartmentIdentityRegistry(code));
  });
  const evidence = new Map<string, Map<string, SequenceEvidence>>();
  let completed = 0;
  let rowsRead = 0;
  let strongRows = 0;
  let checkpointQueue: Promise<void> = Promise.resolve();
  const concurrency = Math.max(2, Number(process.env.IDENTITY_SEED_CONCURRENCY || 8));

  const persistCheckpoint = async (final = false) => {
    for (const [code, bySeq] of evidence) {
      const registry = registries.get(code)!;
      const before = JSON.stringify(registry.entries);
      for (const [aptSeq, found] of bySeq) mergeEvidence(registry, aptSeq, found);
      if (JSON.stringify(registry.entries) !== before) await saveApartmentIdentityRegistry(registry);
    }
    console.log(`R2 원장 시드 ${final ? "저장" : "중간저장"}: ${completed.toLocaleString()}/${targets.length.toLocaleString()} 객체 · 거래 ${rowsRead.toLocaleString()}건 · 근거 ${strongRows.toLocaleString()}건`);
  };

  await runLimited(targets, concurrency, async (target) => {
    const rows = await getApartmentTransactionsFromR2(target.archivedId, [target.year]);
    rowsRead += rows.length;
    const map = evidence.get(target.code) || new Map<string, SequenceEvidence>();
    const candidates = candidatesByCode.get(target.code) || [];
    for (const row of rows as Row[]) {
      if (String(row.lawd_code || "") !== target.code || !row.apartment_id) continue;
      if (canonicalId(String(row.apartment_id), aliases) !== canonicalId(target.archivedId, aliases)) continue;
      const aptSeq = normalizeOfficialAptSeq(row.apt_seq);
      const id = sourceId(row);
      if (!aptSeq || !id) continue;
      const apartmentId = strongMatch(row, target.archivedId, candidates, aliases);
      if (!apartmentId) continue;
      strongRows++;
      const found = map.get(aptSeq) || {
        sample: { apartmentId, row, sourceRecordId: id }, candidateIds: new Set<string>(), sourceIds: new Set<string>(),
      };
      found.candidateIds.add(apartmentId);
      found.sourceIds.add(id);
      map.set(aptSeq, found);
    }
    evidence.set(target.code, map);
    completed++;
    if (completed % 250 === 0 || completed === targets.length) console.log(`진행 ${completed.toLocaleString()}/${targets.length.toLocaleString()} (${(100 * completed / Math.max(targets.length, 1)).toFixed(1)}%)`);
    if (completed % 2500 === 0) {
      checkpointQueue = checkpointQueue.then(() => persistCheckpoint());
      await checkpointQueue;
    }
  });
  await checkpointQueue;
  await persistCheckpoint(true);

  const readBack = new Map<string, ApartmentIdentityRegistry>();
  await runLimited(codes, 12, async (code) => {
    readBack.set(code, await getApartmentIdentityRegistry(code));
  });
  let matched = 0;
  let review = 0;
  let populatedRegions = 0;
  let verifiedRegions = 0;
  for (const code of codes) {
    const registry = readBack.get(code)!;
    if (Object.keys(registry.entries).length) populatedRegions++;
    if (JSON.stringify(registry.entries) !== JSON.stringify(registries.get(code)?.entries || {})) {
      throw new Error(`R2 사후 읽기 불일치: ${code}`);
    }
    verifiedRegions++;
    for (const entry of Object.values(registry.entries)) entry.status === "matched" ? matched++ : review++;
  }
  const totalEntries = matched + review;
  if (completed !== targets.length) throw new Error(`R2 원장 시드 미완료: ${completed}/${targets.length}`);
  if (totalEntries === 0) throw new Error("R2 원장 시드 결과가 0건이라 완료로 처리하지 않습니다.");
  console.log(`R2 사후 읽기 검증 완료: 지역 ${verifiedRegions}/${codes.length}개 · 데이터 보유 ${populatedRegions}개 · apt_seq ${totalEntries.toLocaleString()}개 (matched ${matched.toLocaleString()}, 검수 ${review.toLocaleString()})`);
  console.log(`R2 원장 prefix: transactions/identity-registry/v1/ · 원문 거래 객체 처리 ${completed.toLocaleString()}개`);
}

main().catch((error) => {
  console.error("R2 아파트 식별 원장 시드 실패:", error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
