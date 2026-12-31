/** 분실물 자료를 새로 모아 R2에 저장한다. GitHub Actions(lost-found.yml)가 하루 한 번 실행한다. */
import { getR2JsonObject } from "../src/lib/r2TransactionArchive";
import { LOST_FOUND_KEY, refreshLostFound, type LostFoundSnapshot } from "../src/lib/lostFound";

async function main() {
  const previous = await getR2JsonObject<LostFoundSnapshot | null>(LOST_FOUND_KEY, null);
  const result = await refreshLostFound(previous);
  const count = (source: string) => result.items.filter((it) => it.source === source).length;
  console.log(`분실물 ${result.items.length}건 (서울 ${count("seoul")}건, 포털기관 ${count("portal")}건, 분실신고 ${result.lostAvailable ? count("lost") + "건" : "미승인"}, 경찰서 ${result.policeAvailable ? count("police") + "건" : "미승인"})`);
  if (!result.items.length) process.exitCode = 1;
}
main().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exit(1); });
