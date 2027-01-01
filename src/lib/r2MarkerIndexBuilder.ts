/* eslint-disable @typescript-eslint/no-explicit-any */
import masterApartments from "@/lib/apartments-master.json";
import apartmentOverrides from "@/lib/apartment-overrides.json";
import { APARTMENTS_DATA, getApartmentIdsForCanonicalId } from "@/lib/apartments";
import { MAP_OVERVIEW_KEY, buildMapOverview } from "@/lib/mapOverview";
import { hasVerifiedSales } from "@/lib/verifiedSales";
import { sharedArchivesOf } from "@/lib/sharedLots";
import {repairImports, siteAliases as apartmentIdAliases, transactionSites} from "@/lib/transactionSites";
import {
  buildR2MarkerPriceForApartment,
  getDateWindow,
  resolveLawdCode,
  type MarkerPrices,
} from "@/lib/markerPriceLogic";
import { RANKINGS_KEY, TradeRankingCollector } from "@/lib/tradeRankings";
import { RegionPriceCollector, regionPriceKey } from "@/lib/regionPrice";
import { ArchiveBundle } from "@/lib/r2ArchiveBundle";
import {
  assertR2TransactionArchiveConfigured,
  getR2RawObject,
  listR2ObjectEtags,
  putR2JsonObject,
  putR2RawObject,
  saveR2MarkerPriceIndex,
  setR2ReadThrough,
  type R2MarkerPriceIndex,
} from "@/lib/r2TransactionArchive";

export interface MarkerIndexBuildProgress {
  stage: "listing_r2_objects" | "materializing" | "saving_indexes" | "complete" | "complete_with_errors";
  catalogApartments: number;
  apartmentsWithR2Rows: number;
  completedApartments: number;
  failedApartments: number;
  completedLawds: number;
  totalLawds: number;
}

export async function buildR2MarkerIndexes(
  concurrency = 8,
  onProgress: (progress: MarkerIndexBuildProgress) => void = () => {},
): Promise<MarkerIndexBuildProgress> {
  assertR2TransactionArchiveConfigured();
  const catalog = [...(masterApartments as any[]), ...(apartmentOverrides as any[]), ...transactionSites]
    .filter((apt) => !(apartmentIdAliases as Record<string, string>)[String(apt.id)]);
  const apartments = [...new Map(catalog.map((apt) => [String(apt.id), apt])).values()];
  const byId = new Map(apartments.map((apt) => [String(apt.id), apt]));
  const lawdById = new Map<string, string>();
  const pricesByLawd = new Map<string, Record<string, unknown>>();
  for (const apt of apartments) {
    const lawdCode = resolveLawdCode(apt);
    if (!lawdCode) continue;
    lawdById.set(String(apt.id), lawdCode);
    const prices = pricesByLawd.get(lawdCode) || {};
    prices[String(apt.id)] = null;
    pricesByLawd.set(lawdCode, prices);
  }

  const progress: MarkerIndexBuildProgress = {
    stage: "listing_r2_objects",
    catalogApartments: apartments.length,
    apartmentsWithR2Rows: 0,
    completedApartments: 0,
    failedApartments: 0,
    completedLawds: 0,
    totalLawds: pricesByLawd.size,
  };
  onProgress({ ...progress });

  const wantedYears = new Set(getDateWindow(60).years.map(String));
  const etags = await listR2ObjectEtags("transactions/");
  const yearsByApartment = new Map<string, Set<number>>();
  for (const key of etags.keys()) {
    const match = key.match(/^transactions\/apartments\/([^/]+)\/(\d{4})\.json\.gz$/);
    if (!match || !wantedYears.has(match[2])) continue;
    const canonicalId = (apartmentIdAliases as Record<string, string>)[match[1]] || match[1];
    if (!byId.has(canonicalId)) continue;
    const years = yearsByApartment.get(canonicalId) || new Set<number>();
    years.add(Number(match[2]));
    yearsByApartment.set(canonicalId, years);
  }

  for (const id of byId.keys()) {
    if (repairImports[id] || hasVerifiedSales(id) || sharedArchivesOf(id).length) yearsByApartment.set(id,new Set(getDateWindow(60).years));
  }
  // 시군구별로 읽기 묶음 하나를 열고 닫으므로, 같은 시군구 단지끼리 모아서 처리한다
  const targetsByLawd = new Map<string, [string, Set<number>][]>();
  for (const target of yearsByApartment) {
    const lawdCode = lawdById.get(target[0]);
    if (!lawdCode) continue;
    if (!targetsByLawd.has(lawdCode)) targetsByLawd.set(lawdCode, []);
    targetsByLawd.get(lawdCode)!.push(target);
  }
  const targets = [...targetsByLawd.values()].flat();
  progress.stage = "materializing";
  progress.apartmentsWithR2Rows = targets.length;
  onProgress({ ...progress });
  const reads = { reused: 0, fetched: 0, absent: 0 };
  const rankings = new TradeRankingCollector();
  const regionPrices = new RegionPriceCollector();
  const reverse = new Map<string,string[]>();
  for (const [alias, owner] of Object.entries(apartmentIdAliases)) {
    if (!reverse.has(owner)) reverse.set(owner, []);
    reverse.get(owner)!.push(alias);
  }
  const buildLawd = (group: [string, Set<number>][]) => {
   let cursor = 0;
   return Promise.all(Array.from({ length: Math.min(concurrency, group.length) }, async () => {
    while (cursor < group.length) {
      const [aptId, years] = group[cursor++];
      const apt = byId.get(aptId);
      const lawdCode = lawdById.get(aptId);
      if (apt && lawdCode) {
        try {
          const aliasIds = [...new Set([...(reverse.get(aptId)||[]),...getApartmentIdsForCanonicalId(aptId)])];
          const price = await buildR2MarkerPriceForApartment(apt, [...years].sort((a, b) => b - a), 0, aliasIds, (rows) => { rankings.add(apt, rows); regionPrices.add(apt, rows); });
          (pricesByLawd.get(lawdCode) || {})[aptId] = price;
        } catch (error) {
          progress.failedApartments += 1;
          console.warn(`[R2 marker index] ${aptId} lookup failed:`, error);
        }
      }
      progress.completedApartments += 1;
      if (progress.completedApartments % 100 === 0 || progress.completedApartments === targets.length) {
        onProgress({ ...progress });
      }
    }
   }));
  };
  try {
    for (const [lawdCode, group] of targetsByLawd) {
      const bundle = await new ArchiveBundle({ get: getR2RawObject, put: putR2RawObject }, etags, lawdCode).open();
      setR2ReadThrough((key, fetchText) => bundle.read(key, fetchText));
      await buildLawd(group);
      setR2ReadThrough(null);
      await bundle.close();
      for (const name of ["reused", "fetched", "absent"] as const) reads[name] += bundle.stats[name];
    }
  } finally {
    setR2ReadThrough(null);
  }
  console.log(`거래 파일 ${reads.reused.toLocaleString()}개 재사용, ${reads.fetched.toLocaleString()}개 새로 읽음, 없는 파일 ${reads.absent.toLocaleString()}개 건너뜀`);

  if(progress.failedApartments>0)throw Error("Incomplete price rebuild. Preserving published indexes.");
  progress.stage = "saving_indexes";
  onProgress({ ...progress });
  // 신고가·거래량·최고가 TOP10 (사이트 /rankings 가 이 파일만 읽는다)
  await putR2JsonObject(RANKINGS_KEY, rankings.result());
  // 지역 평당가: 읽지 못한 단지가 1%를 넘으면 평균이 틀어지므로 어제 파일을 그대로 둔다
  if (progress.failedApartments <= targets.length * 0.01) {
    for (const file of regionPrices.files()) await putR2JsonObject(regionPriceKey(file.sigungu), file);
  }
  const generatedAt = new Date().toISOString();
  for (const [lawdCode, prices] of pricesByLawd) {
    const index: R2MarkerPriceIndex = {
      version: 7,
      generatedAt,
      complete: progress.failedApartments === 0,
      prices,
    };
    await saveR2MarkerPriceIndex(lawdCode, index);
    progress.completedLawds += 1;
    if (progress.completedLawds % 20 === 0 || progress.completedLawds === progress.totalLawds) {
      onProgress({ ...progress });
    }
  }

  // 지도를 넓게 볼 때 쓰는 전국 대표 단지 파일. 실패한 단지가 있으면 어제 파일을 그대로 둔다.
  if (!progress.failedApartments) {
    const all = new Map([...pricesByLawd.values()].flatMap((prices) => Object.entries(prices)));
    await putR2JsonObject(MAP_OVERVIEW_KEY, buildMapOverview(APARTMENTS_DATA, (id) => all.get(id) as MarkerPrices | null | undefined));
  }

  progress.stage = progress.failedApartments ? "complete_with_errors" : "complete";
  onProgress({ ...progress });
  return progress;
}
