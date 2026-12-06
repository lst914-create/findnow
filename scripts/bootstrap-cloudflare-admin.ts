import { randomBytes } from "node:crypto";
import { loadEnvConfig } from "@next/env";
import { adminCredentialsConfigured, ADMIN_CREDENTIALS_KEY, buildAdminCredentialDocument, saveAdminCredentialDocument, verifyAdminCredentials } from "../src/lib/adminAuth";
import { getR2JsonObject } from "../src/lib/r2TransactionArchive";

async function main() {
  loadEnvConfig(process.cwd());
  const id = process.env.ADMIN_ID?.trim();
  const password = process.env.ADMIN_PASSWORD;
  if (!id || !password) throw new Error("초기 이관에 ADMIN_ID와 ADMIN_PASSWORD가 필요합니다.");
  const existing = await getR2JsonObject<Record<string, unknown> | null>(ADMIN_CREDENTIALS_KEY, null);
  if (existing) {
    if (await verifyAdminCredentials(id, password)) {
      console.log(JSON.stringify({ ok: true, store: "Cloudflare R2", object: ADMIN_CREDENTIALS_KEY, alreadyProvisioned: true, readbackVerified: true }));
      return;
    }
    throw new Error("Cloudflare에 이미 관리자 인증 자료가 있습니다. 덮어쓰지 않았습니다. 현재 관리자 계정을 확인하세요.");
  }
  const tokenSecret = process.env.ADMIN_JWT_SECRET && process.env.ADMIN_JWT_SECRET.length >= 32
    ? process.env.ADMIN_JWT_SECRET
    : randomBytes(48).toString("base64url");
  const document = buildAdminCredentialDocument(id, password, tokenSecret);
  await saveAdminCredentialDocument(document);
  if (!await adminCredentialsConfigured() || !await verifyAdminCredentials(id, password)) throw new Error("Cloudflare 관리자 인증 정보의 사후 읽기 검증에 실패했습니다.");
  console.log(JSON.stringify({ ok: true, store: "Cloudflare R2", object: "customer-data/admin-auth/v1/credentials.json.gz", readbackVerified: true }));
}

main().catch((error) => { console.error(error instanceof Error ? error.message : "Cloudflare 관리자 인증 초기화 실패"); process.exitCode = 1; });
