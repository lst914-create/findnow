import { NextRequest, NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/adminAuth";
import {
  INSIGHT_CATEGORIES,
  type InsightArticle,
  type InsightCategory,
  type InsightImage,
  type InsightSection,
} from "@/data/insightArticles";
import {
  deleteCustomInsightArticle,
  getAllInsightArticles,
  getCustomInsightArticles,
  saveCustomInsightArticle,
} from "@/lib/insightStore";

function parseBodyToSections(bodyText: string, fallbackHeading: string): InsightSection[] {
  const lines = bodyText.replace(/\r\n/g, "\n").split("\n");
  const sections: InsightSection[] = [];
  let current: InsightSection = {
    heading: fallbackHeading,
    paragraphs: [],
    bullets: [],
  };
  let paragraphBuffer: string[] = [];

  const flushParagraph = () => {
    const text = paragraphBuffer.join(" ").trim();
    if (text) {
      current.paragraphs.push(text);
    }
    paragraphBuffer = [];
  };

  const pushCurrentIfNotEmpty = () => {
    flushParagraph();
    if (
      current.paragraphs.length > 0 ||
      (current.bullets && current.bullets.length > 0)
    ) {
      if (current.bullets && current.bullets.length === 0) {
        delete current.bullets;
      }
      sections.push(current);
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line.startsWith("## ") || line.startsWith("# ")) {
      pushCurrentIfNotEmpty();
      current = {
        heading: line.replace(/^#{1,3}\s+/, "").trim() || "상세 내용",
        paragraphs: [],
        bullets: [],
      };
    } else if (line.startsWith("- ") || line.startsWith("* ")) {
      flushParagraph();
      if (!current.bullets) current.bullets = [];
      const bullet = line.slice(2).trim();
      if (bullet) current.bullets.push(bullet);
    } else if (!line) {
      flushParagraph();
    } else {
      paragraphBuffer.push(line);
    }
  }

  pushCurrentIfNotEmpty();
  return sections;
}

function buildSlug(rawSlug: string | undefined, title: string): string {
  const candidate = (rawSlug || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (candidate.length >= 3) return candidate;
  const asciiTitle = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const suffix = Date.now().toString(36);
  return asciiTitle.length >= 3 ? `${asciiTitle}-${suffix}` : `insight-${suffix}`;
}

function getDefaultRelatedTool(category: InsightCategory) {
  switch (category) {
    case "재개발·정비사업":
      return {
        label: "전국 재개발 지도에서 구역 현황 보기",
        href: "/redevelopment",
        description: "지도 위에서 진행단계별 재개발 구역 위치와 사업성을 확인해 보세요.",
      };
    case "분양·청약":
      return {
        label: "청약·분양 캘린더에서 모집공고 확인하기",
        href: "/subscriptions/calendar",
        description: "예정된 분양 일정과 지역별 청약 단지를 확인해 보세요.",
      };
    case "지역·입지":
      return {
        label: "지역정보에서 동네별 명소·생활 인프라 보기",
        href: "/regional",
        description: "관심 지역의 공원, 문화시설, 랜드마크 정보를 확인해 보세요.",
      };
    default:
      return {
        label: "전국 아파트 실거래가 지도에서 바로 확인하기",
        href: "/",
        description: "지도 마커와 상세 분석에서 최근 거래월 평균 시세를 비교해 보세요.",
      };
  }
}

export async function GET(request: NextRequest) {
  if (!(await isAdminRequest(request))) {
    return NextResponse.json({ error: "관리자 인증이 필요합니다." }, { status: 401 });
  }
  const [customArticles, allArticles] = await Promise.all([
    getCustomInsightArticles(),
    getAllInsightArticles(),
  ]);
  return NextResponse.json({
    customArticles,
    totalCount: allArticles.length,
  });
}

export async function POST(request: NextRequest) {
  if (!(await isAdminRequest(request))) {
    return NextResponse.json({ error: "관리자 인증이 필요합니다." }, { status: 401 });
  }

  try {
    const body = await request.json();
    const title = String(body.title || "").trim();
    const summary = String(body.summary || "").trim();
    const bodyText = String(body.body || "").trim();
    const rawCategory = String(body.category || "실거래·시세") as InsightCategory;
    const category: InsightCategory = INSIGHT_CATEGORIES.includes(rawCategory)
      ? rawCategory
      : "실거래·시세";

    if (!title || !summary || !bodyText) {
      return NextResponse.json(
        { error: "제목, 요약, 본문을 모두 입력해 주세요." },
        { status: 400 }
      );
    }

    const slug = buildSlug(body.slug, title);
    const today = new Date().toISOString().slice(0, 10);
    const sections = parseBodyToSections(bodyText, "핵심 내용");
    if (sections.length === 0) {
      return NextResponse.json(
        { error: "본문 내용을 입력해 주세요." },
        { status: 400 }
      );
    }

    const keyTakeaways = String(body.keyTakeawaysText || "")
      .split(/\r?\n/)
      .map((line) => line.replace(/^[-•*]\s*/, "").trim())
      .filter(Boolean);

    const images: InsightImage[] = [];
    const imageUrl1 = String(body.imageUrl1 || "").trim();
    const imageUrl2 = String(body.imageUrl2 || "").trim();
    if (imageUrl1) {
      images.push({
        src: imageUrl1,
        alt: `${title} 대표 이미지`,
        caption: String(body.imageCaption1 || "").trim() || undefined,
      });
    }
    if (imageUrl2) {
      images.push({
        src: imageUrl2,
        alt: `${title} 참고 이미지`,
        caption: String(body.imageCaption2 || "").trim() || undefined,
      });
    }

    const readMinutes = Math.max(
      2,
      Math.min(15, Math.ceil(bodyText.length / 450))
    );

    const keywords = String(body.keywordsText || "")
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);

    const article: InsightArticle = {
      slug,
      title,
      category,
      summary,
      publishedAt: today,
      updatedAt: today,
      readMinutes,
      keywords: keywords.length > 0 ? keywords : [category, "부동산 가이드", "찾아줘"],
      keyTakeaways:
        keyTakeaways.length > 0
          ? keyTakeaways
          : [summary],
      images: images.length > 0 ? images : undefined,
      sections,
      relatedTool: getDefaultRelatedTool(category),
      isCustom: true,
    };

    const customArticles = await saveCustomInsightArticle(article);
    return NextResponse.json({ ok: true, article, customArticles });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "글 저장 중 오류가 발생했습니다.",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  if (!(await isAdminRequest(request))) {
    return NextResponse.json({ error: "관리자 인증이 필요합니다." }, { status: 401 });
  }
  try {
    const { searchParams } = new URL(request.url);
    const slug = String(searchParams.get("slug") || "").trim();
    if (!slug) {
      return NextResponse.json({ error: "삭제할 글 slug가 필요합니다." }, { status: 400 });
    }
    const customArticles = await deleteCustomInsightArticle(slug);
    return NextResponse.json({ ok: true, customArticles });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "글 삭제 중 오류가 발생했습니다.",
      },
      { status: 500 }
    );
  }
}
