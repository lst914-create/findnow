/** 보관 파일의 원래 단지: [시군구 코드, 동, 지번, 이름] */
export type SiteSource = [string, string, string, string];
export type SiteMatcher = (owner: string, archive: string, row: Record<string, unknown>) => boolean;

const compact = (s: unknown) => String(s || "").replace(/\s/g, "");

export const matchesSiteSource = (source: SiteSource, row: Record<string, unknown>) =>
  row.lawd_code === source[0] && compact(row.umd_name) === compact(source[1])
  && compact(row.jibun_raw) === compact(source[2]) && compact(row.apt_name_raw) === compact(source[3]);
