import { matchesSiteSource, type SiteSource } from './siteArchiveMatch';
import repairs from './site-repairs.json';
export const repairImports:Record<string,string> = repairs.imports;
const coordinates:Record<string,number[]> = repairs.coords;
import sites from './transaction-sites.json';
import sources from './molit-source-apartments.json';
import aliases from './apartment-id-aliases.json';

const points: Record<string, number[]> = sites.points;
// Original contract parcel -> verified completed complex. Match only the named source archive.
const completedSites: Record<string,string> = {
 "molit-26710-17fcb5a7860c54090da66d6b":"kapt-A10023692", // 부산기장 A2, 웨이브리즈
 "molit-26230-1c0ccdc2915e70284d47669c":"kapt-A10023625", // 전포동 927
 "molit-48123-3e523e073ed302ba072f4b30":"molit-48123-f9903136d4ba004f61eeafaa", // 안민동 686
};
const matches: Record<string, string> = {...sites.matches,...repairs.redirects,...completedSites};
const labels: Record<string, string> = sites.labels;
const sourceById = new Map(sources.map(t => [t.id,t]));
const originalAliases: Record<string,string> = aliases;
const siteId = (id: string) => points[id] ? id.replace(/^molit-/, 'site-') : id;
export const siteAliases: Record<string,string> = {...aliases,...matches};
const redirects: Record<string,string> = repairs.redirects;
// 지도 위치가 있어도 다른 단지로 합치기로 확인한 곳은 합친 단지를 따른다 (예전 site- 주소도 함께)
for (const id of Object.keys(points)) {
  if (redirects[id]) siteAliases[siteId(id)] = redirects[id];
  else siteAliases[id] = siteId(id);
}
for (const id of Object.keys(siteAliases)) {
  let owner = siteAliases[id];
  const seen = new Set([id]);
  while (Object.hasOwn(siteAliases,owner)) {
    if (seen.has(owner)) throw Error('Cyclic apartment alias ' + id);
    seen.add(owner);
    owner = siteAliases[owner];
  }
  siteAliases[id] = owner;
}
type Site = Omit<(typeof sources)[number], 'lat'|'lng'> & {lat:number|null;lng:number|null};
const rawTransactionSites: Site[] = sources.flatMap<Site>(t => {
  const fixed = coordinates[t.id];
  if (fixed && !siteAliases[t.id]) return [{...t,lat:fixed[0],lng:fixed[1]}];
  const point = points[t.id];
  if (point && !redirects[t.id]) return [{...t,id:siteId(t.id),name:labels[t.id] || t.name,lat:point[0],lng:point[1]}];
  return siteAliases[t.id] ? [] : [t];
});
rawTransactionSites.push(...(repairs.newSites as unknown as Site[]));

// 같은 동(읍면동) + 250m 이내에서 동 호수·지번 표기만 다르게 쪼개진 소규모 단지들을 대표 마커 1개로 통합
function extractDongGroupKey(name: string): { key: string; display: string } {
  let s = (name || '').trim();
  s = s.replace(/\s*\(\s*(?:\d+(?:-\d+)?|\d+동|[A-Za-z]동|[가-하]동)\s*\)\s*$/g, '');
  s = s.replace(/[\s\-_]*(?:\d{1,3}동|[A-Za-z]동|[가-하]동)\s*$/g, '');
  s = s.replace(/(아파트|빌라|타운|맨션|그린|부영|우림|노엘|하이빌|동흥)\s*\d{3}\s*$/g, '$1');
  s = s.replace(/\s+[A-Za-z]\s*$/g, '');
  s = s.replace(/([가-힣])[A-Za-z]$/g, '$1');
  const display = s.trim() || name;
  const key = display.replace(/\s+/g, '').replace(/(아파트|APT|apt)$/i, '').toLowerCase();
  return { key, display };
}

function siteDistanceMeters(a: Site, b: Site): number {
  if (a.lat == null || a.lng == null || b.lat == null || b.lng == null) return Infinity;
  const R = 6371000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) *
      Math.cos((b.lat * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}

const dongBuckets = new Map<string, Array<{ site: Site; display: string }>>();
for (const site of rawTransactionSites) {
  if (site.lat == null || site.lng == null) continue;
  const { key, display } = extractDongGroupKey(site.name);
  if (key.length < 2) continue;
  const bucketKey = `${site.sgg_cd}|${site.district}|${key}`;
  const list = dongBuckets.get(bucketKey) || [];
  list.push({ site, display });
  dongBuckets.set(bucketKey, list);
}

const droppedSiteIds = new Set<string>();
const mergedNameById = new Map<string, string>();
for (const items of dongBuckets.values()) {
  if (items.length < 2) continue;
  const visited = new Array(items.length).fill(false);
  for (let i = 0; i < items.length; i++) {
    if (visited[i]) continue;
    const group = [items[i]];
    visited[i] = true;
    for (let j = i + 1; j < items.length; j++) {
      if (!visited[j] && siteDistanceMeters(items[i].site, items[j].site) <= 250) {
        visited[j] = true;
        group.push(items[j]);
      }
    }
    if (group.length >= 2) {
      const canonical = group[0];
      mergedNameById.set(canonical.site.id, canonical.display);
      for (let k = 1; k < group.length; k++) {
        const dupId = group[k].site.id;
        droppedSiteIds.add(dupId);
        siteAliases[dupId] = canonical.site.id;
      }
    }
  }
}

if (droppedSiteIds.size > 0) {
  for (const [aliasId, ownerId] of Object.entries(siteAliases)) {
    if (droppedSiteIds.has(ownerId)) {
      siteAliases[aliasId] = siteAliases[ownerId];
    }
  }
}

export const transactionSites: Site[] = rawTransactionSites
  .filter((site) => !droppedSiteIds.has(site.id))
  .map((site) => {
    const cleanName = mergedNameById.get(site.id);
    return cleanName ? { ...site, name: cleanName } : site;
  });
const siteOwners = new Set(Object.keys(matches).map(id=>siteAliases[id]));
export function hasSiteLinks(id:string) {
  return !!repairImports[id] || !!coordinates[id] || siteOwners.has(id) || id.startsWith('site-');
}

// Accept a building's own parcel even where the representative building uses another lot.
export function siteArchiveSource(owner:string, archive:string): SiteSource | null {
  if (siteAliases[archive] !== owner) return null;
  // An older archive may point to a source catalog ID before it points to a map ID.
  let sourceId = archive;
  while (Object.hasOwn(originalAliases,sourceId) && !matches[sourceId] && !points[sourceId]) {
    sourceId = originalAliases[sourceId];
  }
  const source = sourceById.get(sourceId);
  if (!source || (!matches[sourceId] && !points[sourceId])) return null;
  const parcel:Record<string,string>={
    "molit-26230-1c0ccdc2915e70284d47669c":"927",
    "molit-48123-3e523e073ed302ba072f4b30":"686",
  };
  return [source.sgg_cd, source.district, parcel[sourceId]||source.jibun, source.name] as SiteSource;
}

export function matchesSiteArchive(owner:string, archive:string, row:Record<string,unknown>) {
  const source = siteArchiveSource(owner, archive);
  return !!source && matchesSiteSource(source, row);
}
