import {
  getR2JsonObject,
  isR2TransactionArchiveConfigured,
  putR2JsonObject,
} from "@/lib/r2TransactionArchive";

/**
 * Daily real-estate news digest.
 *
 * Every morning (07:00 KST, Vercel cron → /api/cron/news-digest) we pick 5 headlines,
 * one per topic, from Google News RSS search results of the last 24 hours, and store
 * them in R2 so past days stay browsable. Only headline, outlet, time and link are kept;
 * article bodies are never copied. Same-story headlines from other outlets are attached
 * as "related coverage".
 */

export const NEWS_TOPICS = [
  { key: "policy", label: "정책·제도", icon: "🏛️", query: "부동산 대책 OR 주택 정책 OR 국토부 주택 OR 부동산 규제" },
  { key: "market", label: "시세·거래", icon: "📈", query: "아파트 매매 OR 집값 OR 아파트값 OR 실거래가" },
  { key: "subscription", label: "분양·청약", icon: "🏗️", query: "아파트 청약 OR 아파트 분양 OR 분양가" },
  { key: "renewal", label: "재개발·재건축", icon: "🔨", query: "재개발 OR 재건축 OR 정비사업" },
  { key: "rent", label: "전월세·대출", icon: "🏦", query: "전세 OR 월세 OR 주택담보대출 OR 전세대출" },
] as const;

export type NewsTopicKey = (typeof NEWS_TOPICS)[number]["key"];

export type NewsHeadline = {
  title: string;
  source: string;
  url: string;
  publishedAt: string; // ISO
};

export type NewsDigestItem = NewsHeadline & {
  topic: NewsTopicKey;
  related: NewsHeadline[];
};

export type NewsDigest = {
  date: string; // YYYY-MM-DD (KST)
  generatedAt: string; // ISO
  items: NewsDigestItem[];
};

type NewsIndex = { dates: string[] };

const DIGEST_SIZE = 5;
const R2_INDEX_KEY = "news/index.json";
const r2DigestKey = (date: string) => `news/daily/${date}.json`;
const INDEX_KEEP_DAYS = 90;
/** Digest is published at 07:00 KST; before that, "today" still shows yesterday's. */
export const NEWS_PUBLISH_HOUR_KST = 7;

// Headlines that match the topic query but are not useful market news.
const NOISE_PATTERNS = [
  /\[?부고\]?/, /\[인사\]/, /별세/, /운세/, /포토\]/, /\[사진\]/, /잭팟/, /연예/,
  // SEO listing posts ("청약홈 분양정보 … 공고 30건｜일정 한눈에")
  /청약홈 분양정보/, /공고 링크/, /D-day/i, /｜/,
];
// Headlines that confirm the item is about housing/real estate.
const RELEVANCE_PATTERN =
  /부동산|아파트|주택|집값|청약|분양|재개발|재건축|정비|전세|월세|임대|대출|매매|거래|오피스텔|빌라|토지|국토부|LH|공급|분양가|단지|입주|규제|세금|종부세|양도세|취득세/;

// Outlets preferred as the representative link when several covered the same story.
const MAJOR_OUTLETS = new Set([
  "연합뉴스", "뉴시스", "뉴스1", "한국경제", "매일경제", "머니투데이", "서울경제", "이데일리", "헤럴드경제",
  "아시아경제", "파이낸셜뉴스", "조선일보", "중앙일보", "동아일보", "한겨레", "경향신문", "한국일보", "국민일보",
  "세계일보", "서울신문", "문화일보", "조선비즈", "비즈워치", "이투데이", "아주경제", "머니S", "데일리안",
  "뉴데일리", "대한경제", "KBS", "KBS 뉴스", "MBC", "MBC 뉴스", "SBS", "SBS 뉴스", "YTN", "JTBC", "MBN", "연합뉴스TV",
  "땅집고", "한국경제TV", "매일경제TV", "SBS Biz", "비즈니스포스트", "에너지경제신문", "news.einfomax.co.kr",
]);
const isMajor = (headline: NewsHeadline) => MAJOR_OUTLETS.has(headline.source);

function kstNow(now = new Date()): Date {
  return new Date(now.getTime() + 9 * 60 * 60 * 1000);
}

/** Date (YYYY-MM-DD, KST) whose digest should be current at `now`. */
export function currentDigestDate(now = new Date()): string {
  const kst = kstNow(now);
  if (kst.getUTCHours() < NEWS_PUBLISH_HOUR_KST) kst.setUTCDate(kst.getUTCDate() - 1);
  return kst.toISOString().slice(0, 10);
}

function decodeXml(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&amp;/g, "&")
    .trim();
}

function pickTag(block: string, tag: string): string {
  const match = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, "i"));
  return match ? decodeXml(match[1]) : "";
}

export function parseGoogleNewsRss(xml: string): NewsHeadline[] {
  const items = xml.match(/<item>[\s\S]*?<\/item>/gi) || [];
  const headlines: NewsHeadline[] = [];
  for (const block of items) {
    const rawTitle = pickTag(block, "title");
    const source = pickTag(block, "source");
    const url = pickTag(block, "link");
    const published = new Date(pickTag(block, "pubDate"));
    if (!rawTitle || !url || Number.isNaN(published.getTime())) continue;
    // Google appends " - 언론사" to every title.
    const suffix = source ? ` - ${source}` : "";
    const title = suffix && rawTitle.endsWith(suffix) ? rawTitle.slice(0, -suffix.length).trim() : rawTitle;
    headlines.push({ title, source: source || "언론사", url, publishedAt: published.toISOString() });
  }
  return headlines;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchTopicHeadlines(query: string): Promise<NewsHeadline[]> {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(`${query} when:1d`)}&hl=ko&gl=KR&ceid=KR:ko`;
  let lastStatus = 0;
  // Google answers bursts with 429; back off and retry a couple of times.
  for (const delay of [0, 3_000, 8_000]) {
    if (delay) await sleep(delay);
    const response = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; chajwo-news-digest/1.0)" },
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    if (response.ok) return parseGoogleNewsRss(await response.text());
    lastStatus = response.status;
    if (response.status !== 429 && response.status < 500) break;
  }
  throw new Error(`Google News RSS ${lastStatus}`);
}

/** Meaningful tokens of a headline, used to spot the same story across outlets. */
function headlineTokens(title: string): Set<string> {
  const cleaned = title
    .replace(/\[[^\]]*\]|\([^)]*\)|【[^】]*】/g, " ")
    .replace(/[^\p{L}\p{N}%]+/gu, " ");
  return new Set(
    cleaned
      .split(/\s+/)
      .filter((token) => token.length >= 2 && !GENERIC_TOKENS.has(token) && !/^\d+(년|월|일|주|건)$/.test(token)),
  );
}

// Words almost every housing headline contains; they say nothing about which story it is.
const GENERIC_TOKENS = new Set([
  "부동산", "아파트", "주택", "분양", "청약", "서울", "경기", "전국", "수도권", "지방", "공급", "시장", "단지",
  "정보", "한눈에", "올해", "내년", "이번", "오늘", "최근", "가구", "만에", "속보", "단독", "종합",
]);

function overlap(a: Set<string>, b: Set<string>): number {
  let count = 0;
  for (const token of a) if (b.has(token)) count += 1;
  return count;
}

function isSameStory(a: Set<string>, b: Set<string>): boolean {
  const shared = overlap(a, b);
  return shared >= 3 && shared / Math.max(1, Math.min(a.size, b.size)) >= 0.4;
}

function isUsable(headline: NewsHeadline): boolean {
  return RELEVANCE_PATTERN.test(headline.title) && !NOISE_PATTERNS.some((pattern) => pattern.test(headline.title));
}

type TopicPool = { topic: NewsTopicKey; order: number; usable: NewsHeadline[]; tokens: Set<string>[] };
type Candidate = { pool: TopicPool; seed: number; related: number[]; score: number };

/** Best story in one topic that isn't a repeat of an already chosen story. */
function bestCandidate(pool: TopicPool, chosenTokens: Set<string>[]): Candidate | null {
  const { usable, tokens } = pool;
  const alreadyChosen = (i: number) => chosenTokens.some((taken) => isSameStory(taken, tokens[i]));
  let best: Candidate | null = null;
  usable.forEach((_, seed) => {
    if (alreadyChosen(seed)) return;
    const related = usable
      .map((__, other) => other)
      .filter((other) => other !== seed && isSameStory(tokens[seed], tokens[other]));
    // A story told by another pick (through any of its articles) is a repeat.
    if (related.some(alreadyChosen)) return;
    // Coverage = how many other outlets ran it; a major outlet breaks ties (and lifts lone items).
    const cluster = [seed, ...related];
    const outlets = new Set(cluster.map((i) => usable[i].source)).size - 1;
    const score = outlets * 10 + (cluster.some((i) => isMajor(usable[i])) ? 5 : 0);
    if (!best || score > best.score) best = { pool, seed, related, score };
  });
  return best;
}

function toDigestItem({ pool, seed, related: seedRelated }: Candidate): NewsDigestItem {
  const { usable } = pool;
  // Represent the story with a major outlet's article when one covered it.
  const cluster = [seed, ...seedRelated];
  const index = cluster.find((i) => isMajor(usable[i])) ?? seed;
  const related = cluster
    .filter((i) => i !== index)
    .sort((a, b) => Number(isMajor(usable[b])) - Number(isMajor(usable[a])));
  const lead = usable[index];
  const seenSources = new Set([lead.source]);
  const relatedHeadlines: NewsHeadline[] = [];
  for (const other of related) {
    const candidate = usable[other];
    if (seenSources.has(candidate.source)) continue;
    seenSources.add(candidate.source);
    relatedHeadlines.push(candidate);
    if (relatedHeadlines.length >= 3) break;
  }
  return { ...lead, topic: pool.topic, related: relatedHeadlines };
}

/**
 * Choose the digest's stories: first one per topic, then, if a topic came up empty,
 * the next-biggest remaining stories from any topic until there are 5. Within a
 * topic the story run by the most outlets wins; stories already chosen are skipped.
 * The digest is ordered by coverage so the biggest story leads.
 */
export function selectDigestItems(
  byTopic: { topic: NewsTopicKey; headlines: NewsHeadline[] }[],
): NewsDigestItem[] {
  const pools: TopicPool[] = byTopic.map(({ topic, headlines }, order) => {
    const usable = headlines.filter(isUsable);
    return { topic, order, usable, tokens: usable.map((headline) => headlineTokens(headline.title)) };
  });
  const chosenTokens: Set<string>[] = [];
  const picks: { item: NewsDigestItem; coverage: number; order: number }[] = [];
  const commit = (candidate: Candidate) => {
    for (const member of [candidate.seed, ...candidate.related]) chosenTokens.push(candidate.pool.tokens[member]);
    picks.push({ item: toDigestItem(candidate), coverage: candidate.score, order: candidate.pool.order });
  };

  for (const pool of pools) {
    if (picks.length >= DIGEST_SIZE) break;
    const candidate = bestCandidate(pool, chosenTokens);
    if (candidate) commit(candidate);
  }
  while (picks.length < DIGEST_SIZE) {
    const next = pools
      .map((pool) => bestCandidate(pool, chosenTokens))
      .filter((candidate): candidate is Candidate => candidate !== null)
      .sort((a, b) => b.score - a.score)[0];
    if (!next) break;
    commit(next);
  }

  return picks
    .sort((a, b) => b.coverage - a.coverage || a.order - b.order)
    .slice(0, DIGEST_SIZE)
    .map((pick) => pick.item);
}

export async function buildNewsDigest(date = currentDigestDate()): Promise<NewsDigest> {
  // One topic at a time, with a short gap, so Google doesn't rate-limit the burst.
  const results: PromiseSettledResult<NewsHeadline[]>[] = [];
  for (const [index, topic] of NEWS_TOPICS.entries()) {
    if (index) await sleep(700);
    results.push(...(await Promise.allSettled([fetchTopicHeadlines(topic.query)])));
  }
  const byTopic = NEWS_TOPICS.map((topic, index) => {
    const result = results[index];
    return { topic: topic.key, headlines: result.status === "fulfilled" ? result.value : [] };
  });
  const items = selectDigestItems(byTopic);
  if (items.length === 0) {
    const reasons = results
      .filter((result): result is PromiseRejectedResult => result.status === "rejected")
      .map((result) => String(result.reason));
    throw new Error(`뉴스를 가져오지 못했습니다${reasons.length ? `: ${reasons[0]}` : ""}`);
  }
  return { date, generatedAt: new Date().toISOString(), items };
}

/** Build today's digest and store it in R2 (cron). Idempotent per date unless forced. */
export async function publishNewsDigest(options: { force?: boolean } = {}): Promise<NewsDigest> {
  const date = currentDigestDate();
  const index = await getR2JsonObject<NewsIndex>(R2_INDEX_KEY, { dates: [] });
  if (!options.force && index.dates.includes(date)) {
    const existing = await getR2JsonObject<NewsDigest | null>(r2DigestKey(date), null);
    // A short digest (a topic feed failed) is rebuilt on the next call.
    if (existing && existing.items.length >= DIGEST_SIZE) return existing;
  }
  const digest = await buildNewsDigest(date);
  await putR2JsonObject(r2DigestKey(date), digest);
  const dates = [date, ...index.dates.filter((d) => d !== date)].sort().reverse().slice(0, INDEX_KEEP_DAYS);
  await putR2JsonObject(R2_INDEX_KEY, { dates } satisfies NewsIndex);
  cache.clear();
  return digest;
}

// Small in-process cache so page views don't hit R2 every time.
const CACHE_TTL_MS = 10 * 60 * 1000;
const cache = new Map<string, { at: number; value: unknown }>();
async function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.value as T;
  const value = await load();
  cache.set(key, { at: Date.now(), value });
  return value;
}

export type NewsPageData = {
  digest: NewsDigest | null;
  archiveDates: string[];
  error?: string;
};

/**
 * Digest for the news page. Reads R2; if today's digest is missing (cron hasn't run
 * or failed) it is built and stored on the spot, so the page never shows a stale day.
 */
export async function getNewsPageData(requestedDate?: string): Promise<NewsPageData> {
  const today = currentDigestDate();
  if (!isR2TransactionArchiveConfigured()) {
    try {
      return { digest: await cached(`live:${today}`, () => buildNewsDigest(today)), archiveDates: [today] };
    } catch (error) {
      return { digest: null, archiveDates: [], error: String(error) };
    }
  }

  try {
    let index = await cached("index", () => getR2JsonObject<NewsIndex>(R2_INDEX_KEY, { dates: [] }));
    if (!index.dates.includes(today)) {
      try {
        await publishNewsDigest();
        index = await cached("index", () => getR2JsonObject<NewsIndex>(R2_INDEX_KEY, { dates: [] }));
      } catch (error) {
        console.error("[news] on-demand digest failed:", error);
      }
    }
    const date =
      requestedDate && /^\d{4}-\d{2}-\d{2}$/.test(requestedDate) && index.dates.includes(requestedDate)
        ? requestedDate
        : index.dates[0];
    if (!date) return { digest: null, archiveDates: [], error: "아직 수집된 뉴스가 없습니다." };
    const digest = await cached(`digest:${date}`, () => getR2JsonObject<NewsDigest | null>(r2DigestKey(date), null));
    return { digest, archiveDates: index.dates };
  } catch (error) {
    console.error("[news] page data failed:", error);
    return { digest: null, archiveDates: [], error: "뉴스를 불러오지 못했습니다." };
  }
}

/** RSS용: 저장된 최근 다이제스트들 (새로 만들지는 않는다). */
export async function getRecentDigests(limit = 14): Promise<NewsDigest[]> {
  if (!isR2TransactionArchiveConfigured()) return [];
  const index = await cached("index", () => getR2JsonObject<NewsIndex>(R2_INDEX_KEY, { dates: [] }));
  const digests = await Promise.all(
    index.dates.slice(0, limit).map((date) => cached(`digest:${date}`, () => getR2JsonObject<NewsDigest | null>(r2DigestKey(date), null))),
  );
  return digests.filter((digest): digest is NewsDigest => Boolean(digest?.items?.length));
}
