import {
  INSIGHT_ARTICLES,
  type InsightArticle,
} from "@/data/insightArticles";
import { withRevision } from "@/data/customRevisions";
import {
  getR2JsonObject,
  isR2TransactionArchiveConfigured,
  putR2JsonObject,
} from "./r2TransactionArchive";

const CUSTOM_INSIGHTS_KEY = "insights/articles/v1/custom.json.gz";

export async function getCustomInsightArticles(): Promise<InsightArticle[]> {
  if (!isR2TransactionArchiveConfigured()) return [];
  try {
    const stored = await getR2JsonObject<InsightArticle[]>(CUSTOM_INSIGHTS_KEY, []);
    if (!Array.isArray(stored)) return [];
    return stored.map((article) => ({ ...article, isCustom: true }));
  } catch {
    return [];
  }
}

export async function getAllInsightArticles(): Promise<InsightArticle[]> {
  const custom = await getCustomInsightArticles();
  if (custom.length === 0) return INSIGHT_ARTICLES;
  const customSlugs = new Set(custom.map((item) => item.slug));
  return [
    ...custom.map(withRevision),
    ...INSIGHT_ARTICLES.filter((item) => !customSlugs.has(item.slug)),
  ];
}

export async function getMergedInsightArticleBySlug(
  slug: string
): Promise<InsightArticle | undefined> {
  const all = await getAllInsightArticles();
  return all.find((article) => article.slug === slug);
}

export async function saveCustomInsightArticle(
  article: InsightArticle
): Promise<InsightArticle[]> {
  if (!isR2TransactionArchiveConfigured()) {
    throw new Error("R2 저장소가 설정되어 있지 않아 글을 저장할 수 없습니다.");
  }
  const existing = await getCustomInsightArticles();
  const next = [
    { ...article, isCustom: true },
    ...existing.filter((item) => item.slug !== article.slug),
  ];
  await putR2JsonObject(CUSTOM_INSIGHTS_KEY, next);
  return next;
}

export async function deleteCustomInsightArticle(
  slug: string
): Promise<InsightArticle[]> {
  if (!isR2TransactionArchiveConfigured()) {
    throw new Error("R2 저장소가 설정되어 있지 않아 글을 삭제할 수 없습니다.");
  }
  const existing = await getCustomInsightArticles();
  const next = existing.filter((item) => item.slug !== slug);
  await putR2JsonObject(CUSTOM_INSIGHTS_KEY, next);
  return next;
}
