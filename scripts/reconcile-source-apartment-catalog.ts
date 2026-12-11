/* eslint-disable @typescript-eslint/no-explicit-any */
import * as fs from "node:fs";
import * as path from "node:path";
import { createHash } from "node:crypto";
import masterApartments from "../src/lib/apartments-master.json";
import apartmentOverrides from "../src/lib/apartment-overrides.json";
import apartmentIdAliases from "../src/lib/apartment-id-aliases.json";
import previousSourceApartments from "../src/lib/molit-source-apartments.json";
import { matchesApartmentTransactionName } from "../src/lib/apartmentTransactionAliases";
import { normalizeAptName } from "../src/lib/normalizeAptName";
import { equivalentTransactionDong } from "../src/lib/transactionDong";
import { LAWD_CODES } from "../src/lib/publicDataApi";
import {
  getR2JsonObject,
  putR2JsonObject,
  type R2SourceApartmentEntity,
  type R2SourceApartmentEntityIndex,
} from "../src/lib/r2TransactionArchive";

type CatalogApartment = {
  id: string;
  name: string;
  region?: string;
  district?: string;
  umd_nm?: string;
  jibun?: string;
  built_year?: number;
  sgg_cd?: string;
  bjd_code?: string;
};

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const match = line.trim().match(/^([^#=]+)=(.*)$/);
    if (match && !process.env[match[1].trim()]) process.env[match[1].trim()] = match[2].trim();
  }
}

function legalDong(value: unknown) {
  return String(value || "").normalize("NFKC").replace(/[\s()（）]/g, "");
}

function jibun(value: unknown) {
  let raw = String(value || "").trim().replace(/\s+/g, "");
  if (!raw) return "";
  const mountain = raw.startsWith("산");
  if (mountain) raw = raw.slice(1);
  const [mainPart = "", subPart = "0"] = raw.split("-");
  const main = Number.parseInt(mainPart, 10);
  const sub = Number.parseInt(subPart, 10) || 0;
  if (Number.isNaN(main)) return String(value || "").trim();
  return `${mountain ? "산" : ""}${main}${sub > 0 ? `-${sub}` : ""}`;
}

function canonicalName(value: unknown) {
  return normalizeAptName(String(value || "")).replace(/(아파트|apt)$/i, "");
}

function apartmentNameSimilarity(left: unknown, right: unknown) {
  const a = canonicalName(left);
  const b = canonicalName(right);
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (Math.min(a.length, b.length) >= 3 && (a.includes(b) || b.includes(a))) return 0.94;
  const bigrams = (value: string) => {
    const result = new Set<string>();
    for (let index = 0; index < value.length - 1; index++) result.add(value.slice(index, index + 2));
    return result;
  };
  const leftBigrams = bigrams(a);
  const rightBigrams = bigrams(b);
  let intersection = 0;
  for (const value of leftBigrams) if (rightBigrams.has(value)) intersection++;
  const bigramDice = leftBigrams.size + rightBigrams.size
    ? (2 * intersection) / (leftBigrams.size + rightBigrams.size)
    : 0;
  const leftCharacters = new Map<string, number>();
  const rightCharacters = new Map<string, number>();
  for (const character of a) leftCharacters.set(character, (leftCharacters.get(character) || 0) + 1);
  for (const character of b) rightCharacters.set(character, (rightCharacters.get(character) || 0) + 1);
  let sharedCharacters = 0;
  for (const [character, count] of leftCharacters) sharedCharacters += Math.min(count, rightCharacters.get(character) || 0);
  const characterDice = (2 * sharedCharacters) / (a.length + b.length);
  return Math.max(bigramDice, characterDice);
}

function regionCatalog(code: string, region: string, apartments: CatalogApartment[]) {
  const candidates = apartments.filter((apartment) =>
    apartment.sgg_cd === code
    || String(apartment.bjd_code || "").startsWith(code)
    || apartment.region === region
  );
  const byDong = new Map<string, CatalogApartment[]>();
  for (const apartment of candidates) {
    const dong = legalDong(apartment.umd_nm || apartment.district);
    if (!dong) continue;
    const rows = byDong.get(dong) || [];
    rows.push(apartment);
    byDong.set(dong, rows);
  }
  return byDong;
}

function findExistingCatalogMatch(
  entity: R2SourceApartmentEntity,
  candidatesByDong: Map<string, CatalogApartment[]>,
) {
  const sourceDong = legalDong(entity.umd_name);
  const sourceParcel = jibun(entity.jibun);
  if (!sourceDong || !sourceParcel) return { targetId: null, candidates: [] as string[], warning: undefined as string | undefined };
  const candidates = [...(candidatesByDong.get(sourceDong) || [])];
  const hasExactParcel = candidates.some((apt) => jibun(apt.jibun) === sourceParcel);
  for (const [dong, rows] of candidatesByDong) {
    if (hasExactParcel) break;
    if (dong === sourceDong || !equivalentTransactionDong(dong, sourceDong)) continue;
    candidates.push(...rows.filter((apt) => jibun(apt.jibun) === sourceParcel
      && matchesApartmentTransactionName(entity.name, apt)));
  }
  const parcelMatches = candidates.filter((apt) => jibun(apt.jibun) === sourceParcel);
  const parcelIds = [...new Set(parcelMatches.map((apt) => apt.id))];
  if (!parcelIds.length) return { targetId: null, candidates: [] as string[] };

  const nameMatches = candidates.filter((apt) => matchesApartmentTransactionName(entity.name, apt));
  const nameIds = [...new Set(nameMatches.map((apt) => apt.id))];
  const evidenceCandidates = [...new Map([...parcelMatches, ...nameMatches].map((apt) => [apt.id, apt])).values()];
  const exactNameMatches = candidates.filter((apt) => canonicalName(entity.name) === canonicalName(apt.name));
  if (exactNameMatches.length === 1 && canonicalName(entity.name).length >= 4 && !parcelIds.includes(exactNameMatches[0].id)) {
    const sourceYear = Number(entity.build_year || 0);
    const catalogYear = Number(exactNameMatches[0].built_year || 0);
    const yearDiff = sourceYear && catalogYear ? Math.abs(sourceYear - catalogYear) : 0;
    return {
      targetId: exactNameMatches[0].id,
      candidates: [exactNameMatches[0].id],
      method: "dong_name_similarity" as const,
      warning: [
        `법정동·정규화 단지명 정확 일치, 지번 불일치 (원문 ${sourceParcel}, 사이트 ${jibun(exactNameMatches[0].jibun) || "없음"})`,
        yearDiff > 1 ? `준공연도 차이 ${yearDiff}년 (출처 ${sourceYear}, 마스터 ${catalogYear})` : undefined,
      ].filter(Boolean).join("; "),
    };
  }
  const normalizedSourceName = canonicalName(entity.name);
  if (parcelIds.length > 1 && normalizedSourceName.length >= 2) {
    const parcelNameMatches = parcelMatches.filter((apt) => canonicalName(apt.name).includes(normalizedSourceName));
    const parcelNameIds = [...new Set(parcelNameMatches.map((apt) => apt.id))];
    if (parcelNameIds.length === 1) {
      const apartment = parcelNameMatches.find((apt) => apt.id === parcelNameIds[0])!;
      const sourceYear = Number(entity.build_year || 0);
      const catalogYear = Number(apartment.built_year || 0);
      const yearDiff = sourceYear && catalogYear ? Math.abs(sourceYear - catalogYear) : 0;
      if (!sourceYear || !catalogYear || yearDiff <= 1) {
        return {
          targetId: apartment.id,
          candidates: [apartment.id],
          method: "parcel_name_similarity" as const,
          warning: yearDiff > 1 ? `준공연도 차이 ${yearDiff}년 (출처 ${sourceYear}, 마스터 ${catalogYear})` : undefined,
        };
      }
    }
  }
  if (evidenceCandidates.length > 1 && canonicalName(entity.name).length >= 4) {
    const ranked = evidenceCandidates
      .map((apartment) => ({ apartment, score: apartmentNameSimilarity(entity.name, apartment.name) }))
      .sort((left, right) => right.score - left.score);
    const first = ranked[0];
    const second = ranked[1];
    if (first && first.score >= 0.82 && first.score - (second?.score || 0) >= 0.15) {
      const sourceYear = Number(entity.build_year || 0);
      const catalogYear = Number(first.apartment.built_year || 0);
      const yearDiff = sourceYear && catalogYear ? Math.abs(sourceYear - catalogYear) : 0;
      const parcelConflict = !parcelIds.includes(first.apartment.id);
      return {
        targetId: first.apartment.id,
        candidates: [first.apartment.id],
        method: "dong_name_similarity" as const,
        warning: [
          parcelConflict ? `단지명·법정동 유사도 우선 연결 (원문 지번 ${sourceParcel}, 사이트 지번 ${jibun(first.apartment.jibun) || "없음"})` : undefined,
          yearDiff > 1 ? `준공연도 차이 ${yearDiff}년 (출처 ${sourceYear}, 마스터 ${catalogYear})` : undefined,
        ].filter(Boolean).join("; ") || undefined,
      };
    }
  }
  if (nameIds.length && (nameIds.length !== 1 || nameIds[0] !== parcelIds[0])) {
    if (nameIds.length !== 1 || !parcelIds.includes(nameIds[0])) {
      return { targetId: null, candidates: [...new Set([...parcelIds, ...nameIds])] };
    }
  }

  if (nameIds.length === 1 && parcelIds.includes(nameIds[0])) {
    const sourceYear = Number(entity.build_year || 0);
    const catalogYear = Number(parcelMatches.find((apt) => apt.id === nameIds[0])?.built_year || 0);
    const yearDiff = sourceYear && catalogYear ? Math.abs(sourceYear - catalogYear) : 0;
    return {
      targetId: nameIds[0],
      candidates: [nameIds[0]],
      method: "parcel_name_similarity" as const,
      warning: yearDiff > 1 ? `준공연도 차이 ${yearDiff}년 (출처 ${sourceYear}, 마스터 ${catalogYear})` : undefined,
    };
  }

  if (parcelIds.length > 1 && canonicalName(entity.name).length >= 3) {
    const ranked = [...parcelMatches]
      .map((apartment) => ({ apartment, score: apartmentNameSimilarity(entity.name, apartment.name) }))
      .sort((left, right) => right.score - left.score);
    const first = ranked[0];
    const second = ranked[1];
    if (first && first.score >= 0.82 && first.score - (second?.score || 0) >= 0.15) {
      const sourceYear = Number(entity.build_year || 0);
      const catalogYear = Number(first.apartment.built_year || 0);
      const yearDiff = sourceYear && catalogYear ? Math.abs(sourceYear - catalogYear) : 0;
      return {
        targetId: first.apartment.id,
        candidates: [first.apartment.id],
        method: "parcel_name_similarity" as const,
        warning: yearDiff > 1 ? `준공연도 차이 ${yearDiff}년 (출처 ${sourceYear}, 마스터 ${catalogYear})` : undefined,
      };
    }
  }
  if (parcelIds.length !== 1) return { targetId: null, candidates: parcelIds };

  const sourceYear = Number(entity.build_year || 0);
  const catalogYear = Number(parcelMatches[0].built_year || 0);
  const yearDiff = sourceYear && catalogYear ? Math.abs(sourceYear - catalogYear) : 0;
  return {
    targetId: parcelIds[0],
    candidates: parcelIds,
    method: "unique_legal_dong_parcel" as const,
    warning: yearDiff > 1 ? `준공연도 차이 ${yearDiff}년 (출처 ${sourceYear}, 마스터 ${catalogYear})` : undefined,
  };
}

function sourceIdentityKey(entity: R2SourceApartmentEntity) {
  const name = canonicalName(entity.name);
  const dong = legalDong(entity.umd_name);
  const parcel = jibun(entity.jibun);
  if (!name || !dong || !parcel) return `id:${entity.id}`;
  return [entity.lawd_code, dong, parcel, name, entity.build_year || ""].join("|");
}

function sourceCatalogId(key: string) {
  const [lawdCode] = key.split("|");
  const digest = createHash("sha256").update(key).digest("hex").slice(0, 24);
  return `molit-${lawdCode}-${digest}`;
}

async function main() {
  loadEnvLocal();
  const codes = [...new Set(LAWD_CODES.map((entry) => entry.code))];
  const currentAliases = { ...(apartmentIdAliases as Record<string, string>) };
  const catalog = [
    ...(masterApartments as CatalogApartment[]),
    ...(apartmentOverrides as CatalogApartment[]),
  ].filter((apartment) => !currentAliases[apartment.id]);
  const previousSourceCatalogIds = new Set((previousSourceApartments as CatalogApartment[]).map((apartment) => apartment.id));
  const catalogIds = new Set(catalog.map((apartment) => apartment.id));
  const candidateIndexes = new Map<string, Map<string, CatalogApartment[]>>();
  for (const code of codes) {
    const region = LAWD_CODES.find((entry) => entry.code === code)?.region || "";
    candidateIndexes.set(code, regionCatalog(code, region, catalog));
  }

  let cursor = 0;
  let readCount = 0;
  const indexes = new Map<string, R2SourceApartmentEntityIndex>();
  async function readWorker() {
    while (true) {
      const index = cursor++;
      if (index >= codes.length) return;
      const code = codes[index];
      const data = await getR2JsonObject<R2SourceApartmentEntityIndex>(
        `transactions/source-apartments/v1/${code}.json.gz`,
        { version: 1, lawd_code: code, updated_at: "", entities: {} },
      );
      indexes.set(code, data);
      readCount++;
      if (readCount % 40 === 0 || readCount === codes.length) console.log(`R2 출처 색인 ${readCount}/${codes.length} 지역 조회`);
    }
  }
  await Promise.all(Array.from({ length: 4 }, readWorker));

  const aliasUpdates: Record<string, string> = {};
  const sourceOnlyGroups = new Map<string, R2SourceApartmentEntity[]>();
  const matchResultById = new Map<string, ReturnType<typeof findExistingCatalogMatch>>();
  let existingCatalogMatchedIds = 0;
  let ambiguousSourceEntities = 0;
  let yearWarningMatches = 0;

  for (const code of codes) {
    const byDong = candidateIndexes.get(code)!;
    const entities = Object.values(indexes.get(code)?.entities || {});
    const groupMap = new Map<string, R2SourceApartmentEntity[]>();
    const parcelKey = (e: R2SourceApartmentEntity) => JSON.stringify([e.lawd_code, legalDong(e.umd_name), jibun(e.jibun), e.name.replace(/\s/g, "").replace(/아파트$/, "")]);
    const facts = new Map<string, { years: Set<number>; sequences: Set<string> }>();
    for (const e of entities) {
      if (!e.jibun || !e.name || !e.umd_name) continue;
      const key = parcelKey(e);
      const fact = facts.get(key) || { years: new Set<number>(), sequences: new Set<string>() };
      if (e.build_year) fact.years.add(e.build_year);
      if (e.apt_seq) fact.sequences.add(e.apt_seq);
      facts.set(key, fact);
    }
    for (const entity of entities) {
      const match = findExistingCatalogMatch(entity, byDong);
      matchResultById.set(entity.id, match);
      const fact = facts.get(parcelKey(entity));
      const inferredYear = !entity.build_year && fact?.years.size === 1 && fact.sequences.size <= 1
        ? [...fact.years][0] : entity.build_year;
      const key = sourceIdentityKey({ ...entity, build_year: inferredYear });
      const group = groupMap.get(key) || [];
      group.push(entity);
      groupMap.set(key, group);
    }

    for (const [key, group] of groupMap) {
      const matches = group.map((entity) => matchResultById.get(entity.id)!);
      const targetIds = [...new Set(matches.map((match) => match.targetId).filter(Boolean))] as string[];
      const allMatched = matches.every((match) => Boolean(match.targetId));
      if (allMatched && targetIds.length === 1) {
        const targetId = targetIds[0];
        for (const entity of group) {
          if (entity.id !== targetId) aliasUpdates[entity.id] = targetId;
          existingCatalogMatchedIds++;
          if (matchResultById.get(entity.id)?.warning) yearWarningMatches++;
        }
        continue;
      }
      if (matches.some((match) => match.candidates.length > 1)) ambiguousSourceEntities += group.length;
      sourceOnlyGroups.set(key, group);
    }
  }

  const sourceCatalog: Record<string, unknown>[] = [];
  const sourceCatalogIdByEntityId = new Map<string, string>();
  const sourceCatalogGroupMetadata = new Map<string, { id: string; warning?: string; candidates: string[]; members: R2SourceApartmentEntity[] }>();
  for (const [key, members] of sourceOnlyGroups) {
    const first = members[0];
    const id = sourceCatalogId(key);
    const confirmedTarget = currentAliases[id];
    if (confirmedTarget && catalogIds.has(confirmedTarget)) {
      for (const entity of members) {
        const result = matchResultById.get(entity.id)!;
        if (result.targetId && result.targetId !== confirmedTarget) {
          throw new Error(`원장과 지번 대조 결과가 다릅니다: ${entity.id}`);
        }
        matchResultById.set(entity.id, { ...result, targetId: confirmedTarget, method: "unique_legal_dong_parcel" });
        aliasUpdates[entity.id] = confirmedTarget;
        existingCatalogMatchedIds++;
      }
      continue;
    }
    if (catalogIds.has(id)) throw new Error(`출처 단지 ID가 사이트 마스터와 충돌합니다: ${id}`);
    const displayName = members.map((item) => item.name).sort((a, b) => a.length - b.length)[0] || "미상 단지";
    const candidates = [...new Set(members.flatMap((item) => matchResultById.get(item.id)?.candidates || []))].sort();
    const warnings = [...new Set(members.map((item) => matchResultById.get(item.id)?.warning).filter(Boolean))];
    const region = LAWD_CODES.find((entry) => entry.code === first.lawd_code)?.region || "";
    sourceCatalog.push({
      id,
      name: displayName,
      region,
      district: first.umd_name,
      sgg_cd: first.lawd_code,
      jibun: first.jibun || undefined,
      built_year: members.find(item => item.build_year)?.build_year || null,
      area_sqm: null,
      area_pyeong: 0,
      price_min: 0,
      price_max: 0,
      rent_min: 0,
      rent_max: 0,
      is_real_price: true,
      isRealPrice: true,
      household_count: 0,
      lat: null,
      lng: null,
      school_score: 0,
      traffic_score: 0,
      nature_score: 0,
      catalog_source: "molit_transaction",
      source_entity_count: members.length,
      tags: ["국토교통부 실거래 기반"],
    });
    sourceCatalogGroupMetadata.set(key, {
      id,
      warning: warnings.length ? warnings.join("; ") : undefined,
      candidates,
      members,
    });
    for (const entity of members) {
      sourceCatalogIdByEntityId.set(entity.id, id);
      if (entity.id !== id) aliasUpdates[entity.id] = id;
    }
  }

  for (const [aliasId, targetId] of Object.entries(aliasUpdates)) {
    const existing = currentAliases[aliasId];
    if (existing && existing !== targetId && !previousSourceCatalogIds.has(existing)) {
      throw new Error(`기존 단지 별칭과 출처 매칭 결과가 충돌합니다: ${aliasId} (${existing} != ${targetId})`);
    }
    if (catalogIds.has(aliasId) && aliasId !== targetId) {
      throw new Error(`실제 마스터 ID를 별칭으로 덮어쓸 수 없습니다: ${aliasId}`);
    }
    currentAliases[aliasId] = targetId;
  }
  for (const id of sourceCatalogIdByEntityId.values()) delete currentAliases[id];

  let r2WriteCursor = 0;
  let r2WriteDone = 0;
  async function writeWorker() {
    while (true) {
      const index = r2WriteCursor++;
      if (index >= codes.length) return;
      const code = codes[index];
      const data = indexes.get(code)!;
      for (const entity of Object.values(data.entities)) {
        const result = matchResultById.get(entity.id)!;
        const targetId = result.targetId || sourceCatalogIdByEntityId.get(entity.id);
        if (!targetId) throw new Error(`단지 식별 결과가 없습니다: ${entity.id}`);
        entity.site_apartment_id = targetId;
        entity.site_apartment_match = result.targetId ? "matched" : "source_catalog_created";
        entity.site_match_method = result.targetId ? (result.method || "unique_legal_dong_parcel") : "source_catalog_identity";
        entity.site_match_confidence = result.targetId ? "high" : "source_catalog";
        entity.site_match_warning = result.warning;
        entity.match_candidate_apartment_ids = result.targetId ? undefined : (result.candidates.length ? result.candidates : undefined);
      }
      data.updated_at = new Date().toISOString();
      await putR2JsonObject(`transactions/source-apartments/v1/${code}.json.gz`, data);
      r2WriteDone++;
      if (r2WriteDone % 40 === 0 || r2WriteDone === codes.length) console.log(`R2 사이트 단지 대조 상태 저장 ${r2WriteDone}/${codes.length} 지역`);
    }
  }
  await Promise.all(Array.from({ length: 4 }, writeWorker));

  const dataDir = path.resolve(process.cwd(), "src/lib");
  const sourcePath = path.join(dataDir, "molit-source-apartments.json");
  const aliasesPath = path.join(dataDir, "apartment-id-aliases.json");
  const writeAtomic = (targetPath: string, contents: string) => {
    const temporaryPath = `${targetPath}.tmp`;
    fs.writeFileSync(temporaryPath, contents, "utf8");
    fs.renameSync(temporaryPath, targetPath);
  };
  sourceCatalog.sort((a, b) =>
    `${a.region}|${a.district}|${a.name}|${a.id}`.localeCompare(`${b.region}|${b.district}|${b.name}|${b.id}`, "ko")
  );
  writeAtomic(sourcePath, `${JSON.stringify(sourceCatalog, null, 2)}\n`);
  const sortedAliases = Object.fromEntries(Object.entries(currentAliases).sort(([a], [b]) => a.localeCompare(b)));
  writeAtomic(aliasesPath, `${JSON.stringify(sortedAliases, null, 2)}\n`);

  const sourceEntities = [...indexes.values()].reduce((sum, index) => sum + Object.keys(index.entities).length, 0);
  const report = {
    version: 1,
    completed_at: new Date().toISOString(),
    regions: codes.length,
    source_entities: sourceEntities,
    existing_site_matches: existingCatalogMatchedIds,
    existing_site_match_year_warnings: yearWarningMatches,
    source_catalog_entries: sourceCatalog.length,
    source_entities_added_to_source_catalog: sourceCatalogIdByEntityId.size,
    ambiguous_source_entities_preserved_as_source_catalog: ambiguousSourceEntities,
    unmatched_source_entities: sourceEntities - existingCatalogMatchedIds - sourceCatalogIdByEntityId.size,
    alias_entries: Object.keys(sortedAliases).length,
  };
  await putR2JsonObject("transactions/source-apartments/catalog/v1-summary.json.gz", report);
  console.log(`완료 ${JSON.stringify(report)}`);
}

loadEnvLocal();
main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
