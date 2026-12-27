/**
 * 청약 공고의 평면도가 들어 있는 원본 자료를 찾는다.
 * 평면도 이미지는 사업주체·시공사의 저작물이라 복제하지 않고, 공식 출처의 파일·페이지로 바로 연결한다.
 *  - 민간 분양: 청약홈 모집공고문 PDF + 분양 공식 홈페이지(평면 안내)
 *  - LH 분양: LH 청약플러스 공고 상세 + 팸플릿 PDF(주택형별 평면도 수록) + 모집공고문 PDF
 */
import evidence from "./noticeEvidence.json";
export type SubscriptionDocument = {
  kind: "pamphlet" | "notice" | "homepage" | "lh-page" | "layout";
  label: string;
  url: string;
  note?: string;
};

type NoticeLike = {
  id: string;
  name: string;
  developer?: string;
  homepage?: string;
  pblancUrl?: string;
  recruitDate?: string;
};

const UA = { "User-Agent": "Mozilla/5.0 (compatible; findnow-docs/1.0)" };
const cache = new Map<string, { at: number; docs: SubscriptionDocument[] }>();
const TTL = 6 * 60 * 60 * 1000;

async function text(url: string): Promise<string> {
  const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(8000), cache: "no-store" });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.text();
}

/** 청약홈 공고 상세에서 '모집공고문 보기' PDF 링크를 찾는다. */
async function applyhomeNoticePdf(pblancUrl?: string): Promise<string | null> {
  if (!pblancUrl || !/^https:\/\/www\.applyhome\.co\.kr\//.test(pblancUrl)) return null;
  const html = await text(pblancUrl).catch(() => "");
  const match = html.match(/https:\/\/static\.applyhome\.co\.kr\/ai\/aia\/getAtchmnfl\.do\?[^"'<>\s]+/);
  return match ? match[0].replace(/&amp;/g, "&") : null;
}

const isLh = (n: NoticeLike) => /한국토지주택공사|LH/.test(n.developer || "") || /apply\.lh\.or\.kr/.test(n.homepage || "");
const blockToken = (name: string) => (name.match(/([A-Z]{1,3}-?\d{1,3}(?:-\d)?)\s*(?:BL|블록|단지)/i)?.[1] || "").toUpperCase().replace(/-/g, "");
const placeToken = (name: string) => (name.split(/\s+/)[0] || "").replace(/(공공주택지구|지구|택지개발|신도시)$/, "");
const compact = (s: string) => s.toUpperCase().replace(/[\s\-]/g, "");

/** LH 공고 목록 API로 같은 공고를 찾아 상세 페이지의 팸플릿·공고문 파일을 꺼낸다. */
async function lhDocuments(n: NoticeLike): Promise<SubscriptionDocument[]> {
  const key = process.env.DATA_GO_KR_API_KEY || process.env.NEXT_PUBLIC_DATA_GO_KR_API_KEY;
  const place = placeToken(n.name);
  if (!key || place.length < 2) return [];
  const recruit = n.recruitDate ? new Date(n.recruitDate) : new Date();
  const ymd = (d: Date) => d.toISOString().slice(0, 10).replace(/-/g, "");
  const from = new Date(recruit.getTime() - 120 * 86400000);
  const to = new Date(Math.min(Date.now(), recruit.getTime() + 60 * 86400000));
  const url = `https://apis.data.go.kr/B552555/lhLeaseNoticeInfo1/lhLeaseNoticeInfo1?serviceKey=${key}&PG_SZ=50&PAGE=1&PAN_NM=${encodeURIComponent(place)}&PAN_ST_DT=${ymd(from)}&PAN_ED_DT=${ymd(to)}`;
  const body = await text(url).catch(() => "[]");
  let list: { PAN_NM: string; PAN_ID: string; DTL_URL: string }[] = [];
  try { list = (JSON.parse(body)[1]?.dsList || []) as typeof list; } catch { return []; }
  const block = blockToken(n.name);
  const candidates = list
    .filter((row) => /apply\.lh\.or\.kr/.test(row.DTL_URL))
    .filter((row) => !block || compact(row.PAN_NM).includes(block))
    .sort((a, b) => b.PAN_ID.localeCompare(a.PAN_ID)); // 정정공고 등 최신 공고 우선
  const pick = candidates[0];
  if (!pick) return [];

  const docs: SubscriptionDocument[] = [{ kind: "lh-page", label: "LH 청약플러스 공고 상세", url: pick.DTL_URL, note: "단지 조감도·배치도, 첨부 자료 전체" }];
  const html = await text(pick.DTL_URL).catch(() => "");
  const files = [...html.matchAll(/fileDownLoad\('(\d+)'\);?"?>\s*([^<]+)</g)].map((m) => ({ id: m[1], name: m[2].trim() }));
  const fileUrl = (id: string) => `https://apply.lh.or.kr/lhapply/lhFile.do?fileid=${id}`;
  const pamphlet = files.find((f) => /팸플릿|팜플렛|리플렛|카탈로그/.test(f.name) && /\.pdf$/i.test(f.name));
  if (pamphlet) docs.unshift({ kind: "pamphlet", label: "팸플릿 PDF (주택형별 평면도)", url: fileUrl(pamphlet.id), note: pamphlet.name });
  const plan = files.find((f) => /평면/.test(f.name));
  if (plan) docs.unshift({ kind: "pamphlet", label: "평면도 자료", url: fileUrl(plan.id), note: plan.name });
  const noticePdf = files.find((f) => /모집공고/.test(f.name) && /\.pdf$/i.test(f.name));
  if (noticePdf) docs.push({ kind: "notice", label: "입주자모집공고문 PDF", url: fileUrl(noticePdf.id), note: noticePdf.name });
  return docs;
}

export async function getSubscriptionDocuments(n: NoticeLike): Promise<SubscriptionDocument[]> {
  const verified=(evidence as Record<string,{url:string}>)[n.id];

  const hit = cache.get(n.id);
  if (hit && Date.now() - hit.at < TTL) return hit.docs;
  const docs: SubscriptionDocument[] = [];
  if (isLh(n)) docs.push(...await lhDocuments(n).catch(() => []));
  if (verified) {
    const old = docs.findIndex(d=>d.kind==="notice");
    if(old>=0) docs.splice(old,1);
    docs.unshift({kind:"notice",label:"모집공고문 PDF",url:verified.url});
  }
  const homepage = (n.homepage || "").trim();
  if (homepage && /^https?:\/\//.test(homepage) && !/apply\.lh\.or\.kr\/?$/.test(homepage)) {
    docs.push({ kind: "homepage", label: "분양 홈페이지 평면 안내", url: homepage, note: "사업주체 공식 홈페이지의 '평면안내·타입안내' 메뉴" });
  }
  if (!docs.some((d) => d.kind === "notice")) {
    const pdf = await applyhomeNoticePdf(n.pblancUrl).catch(() => null);
    if (pdf) docs.push({ kind: "notice", label: "입주자모집공고문 PDF", url: pdf, note: "청약홈 원문 · 주택형·공급면적 상세" });
  }
  cache.set(n.id, { at: Date.now(), docs });
  return docs;
}
