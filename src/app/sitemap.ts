import { GLOSSARY, GLOSSARY_UPDATED } from "@/data/glossary";
import type { MetadataRoute } from "next";
import { getAllInsightArticles } from "@/lib/insightStore";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://findnow.co.kr";
  const now = new Date();
  const insightArticles = await getAllInsightArticles();

  const routes = [
    {
      url: `${baseUrl}`,
      lastModified: now,
      changeFrequency: "daily" as const,
      priority: 1.0,
    },
    {
      url: `${baseUrl}/search`,
      lastModified: now,
      changeFrequency: "daily" as const,
      priority: 0.9,
    },
    {
      url: `${baseUrl}/redevelopment`,
      lastModified: now,
      changeFrequency: "daily" as const,
      priority: 0.9,
    },
    {
      url: `${baseUrl}/subscriptions`,
      lastModified: now,
      changeFrequency: "daily" as const,
      priority: 0.8,
    },
    {
      url: `${baseUrl}/subscriptions/calendar`,
      lastModified: now,
      changeFrequency: "weekly" as const,
      priority: 0.8,
    },
    {
      url: `${baseUrl}/regional`,
      lastModified: now,
      changeFrequency: "weekly" as const,
      priority: 0.7,
    },
    {
      url: `${baseUrl}/insights`,
      lastModified: now,
      changeFrequency: "weekly" as const,
      priority: 0.85,
    },
    {
      url: `${baseUrl}/news`,
      lastModified: now,
      changeFrequency: "daily" as const,
      priority: 0.8,
    },
    {
      url: `${baseUrl}/market-sentiment`,
      lastModified: now,
      changeFrequency: "weekly" as const,
      priority: 0.75,
    },
    {
      url: `${baseUrl}/land-permits`,
      lastModified: now,
      changeFrequency: "daily" as const,
      priority: 0.75,
    },
    {
      url: `${baseUrl}/insights/glossary`,
      lastModified: new Date(GLOSSARY_UPDATED),
      changeFrequency: "monthly" as const,
      priority: 0.75,
    },
    ...GLOSSARY.map((entry) => ({
      url: `${baseUrl}/insights/glossary/${encodeURIComponent(entry.slug)}`,
      lastModified: new Date(GLOSSARY_UPDATED),
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
    ...insightArticles.map((article) => ({
      url: `${baseUrl}/insights/${article.slug}`,
      lastModified: new Date(article.updatedAt),
      changeFrequency: "monthly" as const,
      priority: 0.8,
    })),
    {
      url: `${baseUrl}/community`,
      lastModified: now,
      changeFrequency: "always" as const,
      priority: 0.7,
    },
    {
      url: `${baseUrl}/pricing`,
      lastModified: now,
      changeFrequency: "monthly" as const,
      priority: 0.6,
    },
    {
      url: `${baseUrl}/data`,
      lastModified: now,
      changeFrequency: "monthly" as const,
      priority: 0.5,
    },
    {
      url: `${baseUrl}/terms`,
      lastModified: now,
      changeFrequency: "yearly" as const,
      priority: 0.2,
    },
    {
      url: `${baseUrl}/privacy`,
      lastModified: now,
      changeFrequency: "yearly" as const,
      priority: 0.2,
    },
  ];

  return routes;
}
