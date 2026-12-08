import * as fs from "node:fs";
import * as path from "node:path";
import { getApartmentIdentityRegistry } from "../src/lib/apartmentIdentityRegistry";
import { LAWD_CODES } from "../src/lib/publicDataApi";
import { listR2TransactionObjectKeys } from "../src/lib/r2TransactionArchive";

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
  const keys = await listR2TransactionObjectKeys("transactions/identity-registry/v1/");
  const expectedCodes = [...new Set(LAWD_CODES.map(({ code }) => code))];
  const registries = new Map<string, Awaited<ReturnType<typeof getApartmentIdentityRegistry>>>();
  for (let index = 0; index < expectedCodes.length; index += 12) {
    const batch = expectedCodes.slice(index, index + 12);
    const values = await Promise.all(batch.map((code) => getApartmentIdentityRegistry(code)));
    values.forEach((registry) => registries.set(registry.lawd_code, registry));
  }

  let matched = 0;
  let review = 0;
  let regionsWithEntries = 0;
  const updatedAt: string[] = [];
  for (const registry of registries.values()) {
    const entries = Object.values(registry.entries);
    if (entries.length) regionsWithEntries++;
    if (registry.updated_at) updatedAt.push(registry.updated_at);
    for (const entry of entries) entry.status === "matched" ? matched++ : review++;
  }
  const listedCodes = new Set(keys.map((key) => key.split("/").at(-1)?.replace(/\.json\.gz$/, "")));
  const unknownObjects = [...listedCodes].filter((code) => code && !registries.has(code));
  if (registries.size !== expectedCodes.length || unknownObjects.length) {
    throw new Error(`R2 원장 지역 범위 불일치: 읽기 ${registries.size}/${expectedCodes.length}, 미등록 객체 ${unknownObjects.length}`);
  }
  if (matched + review === 0) throw new Error("R2 원장 데이터가 비어 있습니다.");
  const timestamps = updatedAt.sort();
  console.log(`R2 객체 ${keys.length}개 · 전국 지역 재조회 ${registries.size}/${expectedCodes.length}개 · 데이터 보유 ${regionsWithEntries}개`);
  console.log(`원장 키 ${matched + review}개 · 자동 연결 ${matched}개 · 검수 ${review}개`);
  console.log(`갱신 시각 ${timestamps[0] || "없음"} ~ ${timestamps.at(-1) || "없음"}`);
}

main().catch((error) => {
  console.error("R2 아파트 식별 원장 검증 실패:", error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
