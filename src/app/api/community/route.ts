import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { getR2JsonObject, isR2TransactionArchiveConfigured, putR2JsonObject } from "@/lib/r2TransactionArchive";
import { getPartnerProfile, hashPartnerSecret, partnerMembershipLive } from "@/lib/partnerStore";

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
  if (!profile || profile.manager_secret_hash !== hashPartnerSecret(secret) || profile.status !== "approved" || !partnerMembershipLive(profile)) return null;
  return { author: profile.display_name, badge: profile.role === "business" ? (profile.verified ? "동네 인증 상점" : "로컬 파트너") : (profile.verified ? "인증 중개사" : "중개 파트너"), partnerId: profile.id };
}

// 저장되는 값이라 상대 시간("방금 전") 대신 작성 시각을 남긴다.
const postedAt = () => new Date().toLocaleString("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });

function cleanBadge(value: unknown, fallback: string) {
  const text = typeof value === "string" ? value.trim().slice(0, 20) : "";
  return text && !RESERVED_BADGES.test(text) ? text : fallback;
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
  comments: {
    id: string;
    author: string;
    badge?: string;
    content: string;
    createdAt: string;
    likes: number;
  }[];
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

async function loadPosts(): Promise<CommunityItem[]> {
  if (!isR2TransactionArchiveConfigured()) return loadSeedPosts();
  const stored = await getR2JsonObject<{ posts: CommunityItem[] } | null>(R2_KEY, null);
  return stored?.posts || loadSeedPosts();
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
        poll: poll || undefined,
      };

      const updated = [newPost, ...posts];
      await savePosts(updated);
      return NextResponse.json({ success: true, post: newPost });
    }

    // 2. 댓글 추가
    if (action === "addComment") {
      const { postId, author, badge, content } = body;
      const partner = await verifiedPartnerBadge(req, body.partnerId);
      if (typeof content !== "string" || !content.trim()) return NextResponse.json({ error: "내용을 입력해 주세요." }, { status: 400 });
      const targetPost = posts.find((p) => p.id === postId);
      if (!targetPost) {
        return NextResponse.json({ error: "Post not found" }, { status: 404 });
      }

      const newComment = {
        id: `c-${Date.now()}`,
        author: partner?.author || (typeof author === "string" && author.trim() ? author.trim().slice(0, 30) : "익명"),
        badge: partner?.badge || cleanBadge(badge, "회원"),
        content,
        createdAt: postedAt(),
        likes: 0,
      };

      targetPost.comments.unshift(newComment);
      await savePosts(posts);
      return NextResponse.json({ success: true, comment: newComment });
    }

    // 3. 좋아요 토글
    if (action === "toggleLike") {
      const { postId } = body;
      const targetPost = posts.find((p) => p.id === postId);
      if (!targetPost) {
        return NextResponse.json({ error: "Post not found" }, { status: 404 });
      }

      targetPost.likes += 1;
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
