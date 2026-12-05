import * as fs from "node:fs";
import * as path from "node:path";
import apartments from "../src/lib/apartments-master.json";
import {
  assertR2TransactionArchiveConfigured,
  getApartmentTransactionsFromR2,
  getTransactionCoverageFromR2,
} from "../src/lib/r2TransactionArchive";

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const match = line.trim().match(/^([^#=]+)=(.*)$/);
    if (match && !process.env[match[1].trim()]) process.env[match[1].trim()] = match[2].trim();
  }
}

function getYearsBack(count: number) {
  const now = new Date();
  return Array.from({ length: count }, (_, index) => now.getFullYear() - index);
}

async function main() {
  loadEnvLocal();
  assertR2TransactionArchiveConfigured();

  const lawdCode = "41360"; // 경기 남양주시
  const master = apartments as Array<Record<string, any>>;
  const candidates = master.filter((apt) =>
    String(apt.sgg_cd || apt.bjd_code || "").startsWith(lawdCode) &&
    (String(apt.district || "").includes("다산") || String(apt.umd_nm || "").includes("다산"))
  );
  const years = getYearsBack(5);
  const coverage = await getTransactionCoverageFromR2(lawdCode);
  const months = Array.from({ length: 60 }, (_, index) => {
    const date = new Date(new Date().getFullYear(), new Date().getMonth() - index, 1);
    return `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}`;
  });
  const coverageCount = months.reduce((sum, month) => sum + ["매매", "전월세"].filter((type) => {
    const entry = coverage[month]?.[type];
    return Boolean(entry?.completed_at && entry.total_count === entry.stored_count);
  }).length, 0);

  const samples: Array<{ apartment: Record<string, any>; rows: Array<Record<string, any>> }> = [];
  for (const apartment of candidates) {
    const rows = await getApartmentTransactionsFromR2(apartment.id, years);
    const relevant = rows.filter((row) => row.lawd_code === lawdCode && String(row.umd_name || "").includes("다산"));
    if (relevant.length) samples.push({ apartment, rows: relevant });
    if (samples.length === 5) break;
  }

  console.log(`지역 기준: 경기 남양주시 법정동코드 ${lawdCode} · master의 다산 아파트 ${candidates.length}곳`);
  console.log(`60개월 커버리지: ${coverageCount}/120 구간`);
  console.log("저장 구조: transactions/apartments/{apartmentId}/{year}.json.gz");
  console.log("행 필드: id, source_record_id, apartment_id, lawd_code, bjd_code, umd_code, umd_name, trade_type, deal_date, price, monthly_rent, area_sqm, floor, apt_name_raw, jibun_raw, build_year, apt_seq, is_canceled, cancel_date, contract_term");
  console.log("단지별 실제 적재 예시:");

  for (const { apartment, rows } of samples) {
    const latest = [...rows].sort((a, b) => String(b.deal_date).localeCompare(String(a.deal_date)))[0];
    const areaPyeong = (Number(latest.area_sqm) / 3.305785).toFixed(1);
    const type = latest.trade_type === "매매" ? "매매" : Number(latest.monthly_rent) > 0 ? "월세" : "전세";
    const amount = latest.trade_type === "매매"
      ? `${Number(latest.price).toLocaleString("ko-KR")}만원`
      : `보증금 ${Number(latest.price).toLocaleString("ko-KR")}만원 / 월세 ${Number(latest.monthly_rent || 0).toLocaleString("ko-KR")}만원`;
    console.log(JSON.stringify({
      name: apartment.name,
      apartment_id: apartment.id,
      master_dong: apartment.district,
      source_legal_dong: latest.umd_name,
      jibun: latest.jibun_raw,
      matched_transaction_count_in_archive: rows.length,
      latest: {
        date: latest.deal_date,
        type,
        area_sqm: Number(latest.area_sqm),
        pyeong_approx: Number(areaPyeong),
        floor: latest.floor,
        amount,
        build_year: latest.build_year,
        is_canceled: Boolean(latest.is_canceled),
      },
    }));
  }
  console.log(`표시한 단지 수: ${samples.length}`);
}

main().catch((error) => {
  console.error("다산 R2 실거래 샘플 조회 실패:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
