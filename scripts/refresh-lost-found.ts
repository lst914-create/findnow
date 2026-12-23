/** 분실물 자료를 새로 모아 R2에 저장한다. GitHub Actions(lost-found.yml)가 6시간마다 실행한다. */
import { getR2JsonObject } from "../src/lib/r2TransactionArchive";
import { LOST_FOUND_KEY, refreshLostFound, type LostFoundSnapshot } from "../src/lib/lostFound";

async function main() {
  const previous = await getR2JsonObject<LostFoundSnapshot | null>(LOST_FOUND_KEY, null);
  const result = await refreshLostFound(previous);
  const seoul = result.items.filter((it) => it.source === "seoul").length;
  console.log(`분실물 ${result.items.length}건 (서울 ${seoul}건, 경찰청 ${result.policeAvailable ? result.items.length - seoul + "건" : "미승인"})`);
  if (!result.items.length) process.exitCode = 1;
}
main().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exit(1); });
