import masterApartments from "../src/lib/apartments-master.json";
import { matchesApartmentTransactionName } from "../src/lib/apartmentTransactionAliases";
import {
  getDateWindow,
  matchesApartmentIdentity,
  normalizeDong,
  normalizeJibun,
  resolveLawdCode,
  selectLatestTrade,
} from "../src/lib/markerPriceLogic";
import {
  getApartmentTransactionsFromR2,
  getR2MarkerPriceIndex,
  getUnmatchedTransactionsFromR2,
} from "../src/lib/r2TransactionArchive";

const TARGET_IDS = [
  "kapt-A13824005", // 신천장미1차2차
  "kapt-A13879102", // 잠실5단지아파트 (잠실주공5단지)
  "kapt-A10020486", // 디에이치 대치 에델루이
  "kapt-A10024815", // 롯데캐슬리베아파트: map/detail price parity report
  "kakao-11322897", // 대치풍림아이원1차
  "kakao-11348220", // 역삼브라운스톤
  "kapt-A13508010", // 역삼쌍용플래티넘밸류
];

async function main() {
  const catalog = masterApartments as Array<Record<string, any>>;
  const { fromDate, years } = getDateWindow(60);
  const reports: Record<string, unknown>[] = [];
  const failures: string[] = [];

  for (const id of TARGET_IDS) {
    const apartment = catalog.find((entry) => String(entry.id) === id);
    if (!apartment) {
      failures.push(`${id}: 단지 카탈로그에 없음`);
      continue;
    }

    const lawdCode = resolveLawdCode(apartment);
    const [allRows, index, unmatchedByYear] = await Promise.all([
      getApartmentTransactionsFromR2(id, years),
      getR2MarkerPriceIndex(lawdCode),
      Promise.all(years.map((year) => getUnmatchedTransactionsFromR2(lawdCode, String(year)))),
    ]);
    const identityRows = allRows.filter((row) => matchesApartmentIdentity(row, apartment, lawdCode));
    const currentRows = identityRows.filter((row) => String(row.deal_date || "") >= fromDate && !row.is_canceled);
    const unmatchedAliasCandidates = unmatchedByYear.flat().filter((row) =>
      String(row.lawd_code || row.bjd_code || "").slice(0, 5) === lawdCode
      && normalizeDong(row.umd_name) === normalizeDong(apartment.umd_nm || apartment.district)
      && matchesApartmentTransactionName(row.apt_name_raw, apartment)
      && (normalizeJibun(row.jibun_raw) === normalizeJibun(apartment.jibun)
        || !Number(apartment.built_year || 0) || !Number(row.build_year || 0)
        || Math.abs(Number(apartment.built_year) - Number(row.build_year)) <= 4)
    );
    const indexed = Boolean(index?.complete)
      && Object.prototype.hasOwnProperty.call(index?.prices || {}, id);
    const indexedPrices = indexed ? index?.prices[id] as Record<string, any> | null : null;
    const expectedPrices = {
      sale: selectLatestTrade(identityRows, "매매", Number(apartment.area_sqm || 0), fromDate),
      jeonse: selectLatestTrade(identityRows, "전세", Number(apartment.area_sqm || 0), fromDate),
      wolse: selectLatestTrade(identityRows, "월세", Number(apartment.area_sqm || 0), fromDate),
    };
    const report = {
      apartment: apartment.name,
      id,
      lawdCode,
      archivedIdentityRows: identityRows.length,
      activeRowsIn60Months: currentRows.length,
      unmatchedAliasCandidates: unmatchedAliasCandidates.length,
      markerIndexComplete: Boolean(index?.complete),
      markerIndexHasApartment: indexed,
      markerPrices: indexedPrices ? {
        sale: indexedPrices.sale?.amount ?? null,
        jeonse: indexedPrices.jeonse?.amount ?? null,
        wolse: indexedPrices.wolse?.amount ?? null,
      } : null,
      expectedPrices: Object.fromEntries(Object.entries(expectedPrices).map(([type, price]) => [type, price?.amount ?? null])),
    };
    reports.push(report);
    console.log(JSON.stringify(report));

    if (!index?.complete || !indexed) failures.push(`${id}: 2세대 지도 인덱스 확인 실패`);
    if (unmatchedAliasCandidates.length) failures.push(`${id}: 주소·단지명이 일치하는 미연결 거래 ${unmatchedAliasCandidates.length}건`);
    if (currentRows.length > 0 && !indexedPrices) failures.push(`${id}: 60개월 거래는 있으나 지도 인덱스 가격 없음`);
    for (const type of ["sale", "jeonse", "wolse"] as const) {
      const expectedAmount = expectedPrices[type]?.amount ?? null;
      const indexedAmount = indexedPrices?.[type]?.amount ?? null;
      if (expectedAmount !== indexedAmount) {
        failures.push(`${id}: ${type} 원장·지도 인덱스 가격 불일치 (${expectedAmount ?? "없음"}/${indexedAmount ?? "없음"})`);
      }
    }
  }

  if (failures.length) throw new Error(`단지 실거래 연결 검증 실패: ${failures.join("; ")}`);
  console.log(`대상 ${reports.length}/${TARGET_IDS.length}개 단지의 미연결 후보 및 v2 지도 인덱스를 검증했습니다. 기준 기간 시작일 ${fromDate}.`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});

