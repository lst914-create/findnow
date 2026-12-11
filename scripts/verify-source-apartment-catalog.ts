import * as fs from "node:fs";
import * as path from "node:path";
import masterApartments from "../src/lib/apartments-master.json";
import apartmentOverrides from "../src/lib/apartment-overrides.json";
import apartmentIdAliases from "../src/lib/apartment-id-aliases.json";
import sourceApartments from "../src/lib/molit-source-apartments.json";
import { LAWD_CODES } from "../src/lib/publicDataApi";
import { getR2JsonObject, type R2SourceApartmentEntityIndex } from "../src/lib/r2TransactionArchive";

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const match = line.trim().match(/^([^#=]+)=(.*)$/);
    if (match && !process.env[match[1].trim()]) process.env[match[1].trim()] = match[2].trim();
  }
}

async function main() {
  loadEnvLocal();
  const codes = [...new Set(LAWD_CODES.map((entry) => entry.code))];
  const localCatalogIds = new Set([
    ...(masterApartments as Array<{ id: string }>).map((item) => item.id),
    ...(apartmentOverrides as Array<{ id: string }>).map((item) => item.id),
    ...(sourceApartments as Array<{ id: string }>).map((item) => item.id),
  ]);
  const aliases = apartmentIdAliases as Record<string, string>;
  const counts = { regions: 0, sourceEntities: 0, matched: 0, sourceCatalogCreated: 0, pending: 0, missingSiteIds: 0, missingAliasTargets: 0, candidateReview: 0 };
  const missingTargets = new Set<string>();
  let cursor = 0;
  async function worker() {
    while (true) {
      const index = cursor++;
      if (index >= codes.length) return;
      const code = codes[index];
      const data = await getR2JsonObject<R2SourceApartmentEntityIndex>(`transactions/source-apartments/v1/${code}.json.gz`, {
        version: 1, lawd_code: code, updated_at: "", entities: {},
      });
      counts.regions++;
      for (const entity of Object.values(data.entities)) {
        counts.sourceEntities++;
        if (entity.site_apartment_match === "matched") counts.matched++;
        else if (entity.site_apartment_match === "source_catalog_created") counts.sourceCatalogCreated++;
        else counts.pending++;
        if (!entity.site_apartment_id) counts.missingSiteIds++;
        else if (!localCatalogIds.has(entity.site_apartment_id)) missingTargets.add(entity.site_apartment_id);
        if ((entity.match_candidate_apartment_ids || []).length > 0) counts.candidateReview++;
      }
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker));
  for (const target of Object.values(aliases)) if (!localCatalogIds.has(target)) counts.missingAliasTargets++;
  console.log(JSON.stringify({ ...counts, missingTargetIds: [...missingTargets].slice(0, 20), localCatalogIds: localCatalogIds.size, aliasEntries: Object.keys(aliases).length }, null, 2));
  if (counts.pending || counts.missingSiteIds || counts.missingAliasTargets || missingTargets.size) process.exitCode = 1;
}

loadEnvLocal();
main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
