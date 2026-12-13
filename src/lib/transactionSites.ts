import repairs from './site-repairs.json';
export const repairImports:Record<string,string> = repairs.imports;
const coordinates:Record<string,number[]> = repairs.coords;
import sites from './transaction-sites.json';
import sources from './molit-source-apartments.json';
import aliases from './apartment-id-aliases.json';

const points: Record<string, number[]> = sites.points;
const matches: Record<string, string> = {...sites.matches,...repairs.redirects};
const labels: Record<string, string> = sites.labels;
const sourceById = new Map(sources.map(t => [t.id,t]));
const originalAliases: Record<string,string> = aliases;
const siteId = (id: string) => points[id] ? id.replace(/^molit-/, 'site-') : id;
export const siteAliases: Record<string,string> = {...aliases,...matches};
for (const id of Object.keys(points)) siteAliases[id] = siteId(id);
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
export const transactionSites = sources.flatMap<Site>(t => {
  const fixed = coordinates[t.id];
  if (fixed && !siteAliases[t.id]) return [{...t,lat:fixed[0],lng:fixed[1]}];
  const point = points[t.id];
  if (point) return [{...t,id:siteId(t.id),name:labels[t.id] || t.name,lat:point[0],lng:point[1]}];
  return siteAliases[t.id] ? [] : [t];
});
transactionSites.push(...(repairs.newSites as unknown as Site[]));
const siteOwners = new Set(Object.keys(matches).map(id=>siteAliases[id]));
export function hasSiteLinks(id:string) {
  return !!repairImports[id] || !!coordinates[id] || siteOwners.has(id) || id.startsWith('site-');
}

// Accept a building's own parcel even where the representative building uses another lot.
export function matchesSiteArchive(owner:string, archive:string, row:Record<string,unknown>) {
  if (siteAliases[archive] !== owner) return false;
  // An older archive may point to a source catalog ID before it points to a map ID.
  let sourceId = archive;
  while (Object.hasOwn(originalAliases,sourceId) && !matches[sourceId] && !points[sourceId]) {
    sourceId = originalAliases[sourceId];
  }
  const source = sourceById.get(sourceId);
  if (!source || (!matches[sourceId] && !points[sourceId])) return false;
  const compact = (s:unknown) => String(s || '').replace(/\s/g,'');
  return row.lawd_code === source.sgg_cd && compact(row.umd_name) === compact(source.district)
    && compact(row.jibun_raw) === compact(source.jibun) && compact(row.apt_name_raw) === compact(source.name);
}
