import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { getR2JsonObject, isR2TransactionArchiveConfigured, putR2JsonObject } from "@/lib/r2TransactionArchive";
import { SAMPLE_POST_IDS } from "@/lib/community-data";
import { getPartnerProfile, partnerSecretMatches, partnerMembershipLive } from "@/lib/partnerStore";

// 배포 환경(Vercel)은 파일에 쓸 수 없어 글·댓글이 사라졌다. R2에 저장하고, 처음 한 번만 기존 파일을 옮겨 온다.
const DATA_FILE = path.join(process.cwd(), "src", "lib", "community-store.json");
const R2_KEY = "customer-data/community/v1/posts.json.gz";
// 서버가 확인한 회원에게만 붙이는 뱃지. 글쓴이가 직접 입력하면 지운다.
const RESERVED_BADGES = /동네\s*인증\s*상점|인증\s*중개사|공식\s*파트너|운영자/;

/** 파트너 관리 키로 확인된 유료 파트너면 공식 뱃지와 상호명을 돌려준다. */
async function verifiedPartnerBadge(req: NextRequest, partnerId: unknown) {
  const secret = req.headers.get("x-partner-secret");
  if (typeof partnerId !== "string" || !partnerId || !secret) return null;
  const profile = await getPartnerProfile(partnerId).catch(() => null);
  if (!profile || profile.is_test || !partnerSecretMatches(profile, secret) || profile.status !== "approved" || !partnerMembershipLive(profile)) return null;
  return { author: profile.display_name, badge: profile.role === "business" ? (profile.verified ? "동네 인증 상점" : "로컬 파트너") : (profile.verified ? "인증 중개사" : "중개 파트너"), partnerId: profile.id };
}

// 저장되는 값이라 상대 시간("방금 전") 대신 작성 시각을 남긴다.
const postedAt = () => new Date().toLocaleString("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });

function cleanBadge(value: unknown, fallback: string) {
  const text = typeof value === "string" ? value.trim().slice(0, 20) : "";
  return text && !RESERVED_BADGES.test(text) ? text : fallback;
}

const MAX_COMMENT_LENGTH = 1000;

interface CommunityCommentItem {
  id: string;
  author: string;
  badge?: string;
  content: string;
  createdAt: string;
  likes: number;
  /** 답글 (한 단계까지만) */
  replies?: CommunityCommentItem[];
}

interface CommunityItem {
  id: string;
  targetType?: "apt" | "redev" | "sub" | "general";
  targetId?: string;
  targetName?: string;
  category: "apt" | "redev" | "sub" | "region";
  categoryLabel: string;
  subBadge?: string;
  title: string;
  content: string;
  author: string;
  authorBadge?: string;
  partnerId?: string;
  createdAt: string;
  views: number;
  likes: number;
  tags: string[];
  images?: string[];
  comments: CommunityCommentItem[];
  linkedData?: { type: "apt" | "sub" | "redev" | "region"; name: string; location: string; extraInfo?: string; linkHref?: string };
  poll?: {
    id: string;
    question: string;
    options: { id: string; text: string; votes: number }[];
    totalVotes: number;
    userVotedOptionId?: string;
  };
}

function loadSeedPosts(): CommunityItem[] {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const data = fs.readFileSync(DATA_FILE, "utf-8");
      const parsed = JSON.parse(data);
      return parsed.posts || [];
    }
  } catch (e) {
    console.error("Failed to read community-store.json:", e);
  }
  return [];
}

/** 코드에 넣어 두었던 예시 글은 저장소에 남아 있어도 내보내지 않는다. */
const realPosts = (posts: CommunityItem[]) => posts.filter((p) => !SAMPLE_POST_IDS.has(p.id));

async function loadPosts(): Promise<CommunityItem[]> {
  if (!isR2TransactionArchiveConfigured()) return realPosts(loadSeedPosts());
  const stored = await getR2JsonObject<{ posts: CommunityItem[] } | null>(R2_KEY, null);
  return realPosts(stored?.posts || loadSeedPosts());
}

async function savePosts(posts: CommunityItem[]) {
  if (isR2TransactionArchiveConfigured()) {
    await putR2JsonObject(R2_KEY, { posts, updatedAt: new Date().toISOString() });
    return;
  }
  fs.writeFileSync(DATA_FILE, JSON.stringify({ posts }, null, 2), "utf-8");
}

// GET: /api/community?targetType=apt&targetId=1
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const targetType = searchParams.get("targetType"); // 'apt' | 'redev'
  const targetId = searchParams.get("targetId");     // '1', '29', etc.
  const category = searchParams.get("category");

  const posts = await loadPosts();

  if (targetType && targetId) {
    const filtered = posts.filter(
      (p) => p.targetType === targetType && String(p.targetId) === String(targetId)
    );
    return NextResponse.json({ posts: filtered, count: filtered.length });
  }

  if (category && category !== "all") {
    const filtered = posts.filter((p) => p.category === category);
    return NextResponse.json({ posts: filtered, count: filtered.length });
  }

  return NextResponse.json({ posts, count: posts.length });
}

// POST: /api/community
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { action } = body;
    const posts = await loadPosts();

    // 1. 새 글 작성
    if (action === "createPost") {
      const {
        targetType = "general",
        targetId,
        targetName,
        category = "apt",
        categoryLabel,
        subBadge = "실거주후기",
        title,
        content,
        author,
        authorBadge,
        tags = [],
        poll,
        images,
      } = body;

      const partner = await verifiedPartnerBadge(req, body.partnerId);
      if (typeof content !== "string" || !content.trim()) return NextResponse.json({ error: "내용을 입력해 주세요." }, { status: 400 });
      if (images != null) {
        if (!Array.isArray(images) || images.length > 4) return NextResponse.json({ error: "WEBP 사진은 게시물당 최대 4장까지 첨부할 수 있습니다." }, { status: 400 });
        const validWebpImages = images.every((value) => {
          if (typeof value !== "string") return false;
          const match = value.match(/^data:image\/webp;base64,([A-Za-z0-9+/]+={0,2})$/);
          if (!match) return false;
          const bytes = Buffer.from(match[1], "base64");
          return bytes.length > 12 && bytes.length <= 700 * 1024 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
        });
        if (!validWebpImages) return NextResponse.json({ error: "사진은 700KB 이하의 WEBP 형식으로 등록해 주세요." }, { status: 400 });
      }

      const linked = body.linkedData;
      const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");
      const linkedData: CommunityItem["linkedData"] =
        linked && typeof linked === "object" && text(linked.name, 60) && ["apt", "sub", "redev", "region"].includes(linked.type)
          ? {
              type: linked.type,
              name: text(linked.name, 60),
              location: text(linked.location, 80) || "위치 정보 없음",
              ...(text(linked.extraInfo, 80) ? { extraInfo: text(linked.extraInfo, 80) } : {}),
              linkHref: { apt: "/search", redev: "/redevelopment", sub: "/subscriptions", region: "/regional" }[linked.type as "apt"],
            }
          : undefined;

      const newPost: CommunityItem = {
        id: `post-${Date.now()}`,
        targetType,
        targetId: targetId ? String(targetId) : undefined,
        targetName,
        category,
        categoryLabel: categoryLabel || (category === "apt" ? "아파트 찾기" : "재개발·정비"),
        subBadge,
        title: title || `${targetName || "단지"} 이야기`,
        content,
        author: partner?.author || (typeof author === "string" && author.trim() ? author.trim().slice(0, 30) : "익명회원"),
        authorBadge: partner?.badge || cleanBadge(authorBadge, "입주민"),
        ...(partner ? { partnerId: partner.partnerId } : {}),
        createdAt: postedAt(),
        views: 1,
        likes: 0,
        tags: tags.length > 0 ? tags : [targetName || "부동산"],
        images: images && images.length > 0 ? images : undefined,
        comments: [],
        ...(linkedData ? { linkedData } : {}),
        poll: poll || undefined,
      };

      const updated = [newPost, ...posts];
      await savePosts(updated);
      return NextResponse.json({ success: true, post: newPost });
    }

    // 2. 댓글·답글 추가 (parentId가 있으면 그 댓글의 답글)
    if (action === "addComment") {
      const { postId, author, badge, content, parentId } = body;
      const partner = await verifiedPartnerBadge(req, body.partnerId);
      if (typeof content !== "string" || !content.trim()) return NextResponse.json({ error: "내용을 입력해 주세요." }, { status: 400 });
      if (content.trim().length > MAX_COMMENT_LENGTH) return NextResponse.json({ error: `댓글은 ${MAX_COMMENT_LENGTH}자까지 쓸 수 있어요.` }, { status: 400 });
      const targetPost = posts.find((p) => p.id === postId);
      if (!targetPost) {
        return NextResponse.json({ error: "Post not found" }, { status: 404 });
      }
      targetPost.comments = targetPost.comments || [];

      const newComment: CommunityCommentItem = {
        id: `c-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        author: partner?.author || (typeof author === "string" && author.trim() ? author.trim().slice(0, 30) : "익명"),
        badge: partner?.badge || cleanBadge(badge, "회원"),
        content: content.trim(),
        createdAt: postedAt(),
        likes: 0,
      };

      if (parentId) {
        // 답글은 한 단계까지만: 답글에 답글을 달면 같은 댓글 아래에 이어 붙인다.
        const parent = targetPost.comments.find(
          (c) => c.id === parentId || c.replies?.some((r) => r.id === parentId)
        );
        if (!parent) return NextResponse.json({ error: "답글을 달 댓글을 찾지 못했어요." }, { status: 404 });
        parent.replies = [...(parent.replies || []), newComment];
      } else {
        targetPost.comments.unshift(newComment);
      }
      await savePosts(posts);
      return NextResponse.json({ success: true, comment: newComment, comments: targetPost.comments });
    }

    // 2-1. 댓글·답글 좋아요 (unlike: true면 취소)
    if (action === "likeComment") {
      const { postId, commentId, unlike } = body;
      const targetPost = posts.find((p) => p.id === postId);
      const target = targetPost?.comments
        ?.flatMap((c) => [c, ...(c.replies || [])])
        .find((c) => c.id === commentId);
      if (!targetPost || !target) return NextResponse.json({ error: "Comment not found" }, { status: 404 });
      target.likes = Math.max(0, (target.likes || 0) + (unlike ? -1 : 1));
      await savePosts(posts);
      return NextResponse.json({ success: true, likes: target.likes, comments: targetPost.comments });
    }

    // 3. 좋아요 토글
    if (action === "toggleLike") {
      const { postId, unlike } = body;
      const targetPost = posts.find((p) => p.id === postId);
      if (!targetPost) {
        return NextResponse.json({ error: "Post not found" }, { status: 404 });
      }

      targetPost.likes = Math.max(0, targetPost.likes + (unlike ? -1 : 1));
      await savePosts(posts);
      return NextResponse.json({ success: true, likes: targetPost.likes });
    }

    // 4. 투표 참여
    if (action === "votePoll") {
      const { postId, optionId } = body;
      const targetPost = posts.find((p) => p.id === postId);
      if (!targetPost || !targetPost.poll) {
        return NextResponse.json({ error: "Poll not found" }, { status: 404 });
      }

      const opt = targetPost.poll.options.find((o) => o.id === optionId);
      if (opt) {
        opt.votes += 1;
        targetPost.poll.totalVotes += 1;
        await savePosts(posts);
      }
      return NextResponse.json({ success: true, poll: targetPost.poll });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (err: any) {
    console.error("Community API Error:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
