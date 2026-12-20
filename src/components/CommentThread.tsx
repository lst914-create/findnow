"use client";

import { useEffect, useState } from "react";
import type { CommunityComment } from "@/lib/community-data";
import { getStoredUser } from "@/lib/authStore";
import { partnerAuthFor } from "@/lib/partnerCredentials";

/**
 * 댓글 + 답글(한 단계) 스레드.
 * - CommentThread: 화면만 그린다. 저장은 onAdd/onLike를 넘긴 쪽이 맡는다.
 * - ServerCommentThread: 서버(/api/community)에 저장되는 글의 댓글을 직접 주고받는다.
 */

const LIKED_KEY = "chajwo_liked_comments_v1";

function readLiked(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(LIKED_KEY) || "[]"));
  } catch {
    return new Set();
  }
}

function writeLiked(ids: Set<string>) {
  try {
    localStorage.setItem(LIKED_KEY, JSON.stringify([...ids].slice(-500)));
  } catch {
    /* 저장 공간이 없으면 이번 화면에서만 기억한다 */
  }
}

/** 로그인한 이름이 있으면 그 이름으로 댓글을 단다. */
export function commentAuthorName(): string {
  const user = typeof window !== "undefined" ? getStoredUser() : null;
  return user?.name?.trim() || "";
}

export function countComments(comments: CommunityComment[] | undefined): number {
  return (comments || []).reduce((sum, c) => sum + 1 + (c.replies?.length || 0), 0);
}

type ThreadProps = {
  comments: CommunityComment[];
  onAdd: (content: string, parentId?: string) => Promise<void>;
  onLike: (commentId: string, liked: boolean) => void;
  likedIds: Set<string>;
  /** 처음엔 접어 두고 "댓글 N개 보기"만 보여 준다 (피드 안에서 쓸 때). */
  collapsible?: boolean;
  busy?: boolean;
  error?: string;
};

function Avatar({ name }: { name: string }) {
  return (
    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-[11px] font-black text-indigo-700">
      {(name || "익").slice(0, 1)}
    </span>
  );
}

function CommentBody({
  comment,
  liked,
  onLike,
  onReply,
}: {
  comment: CommunityComment;
  liked: boolean;
  onLike: () => void;
  onReply: () => void;
}) {
  return (
    <div className="flex gap-2.5">
      <Avatar name={comment.author} />
      <div className="min-w-0 flex-1">
        <div className="rounded-2xl bg-slate-50 px-3.5 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="truncate text-xs font-bold text-slate-800">{comment.author}</span>
              {comment.badge && (
                <span className="shrink-0 rounded-md border border-slate-200 bg-white px-1.5 text-[10px] font-semibold text-slate-500">
                  {comment.badge}
                </span>
              )}
            </div>
            <span className="shrink-0 text-[10px] text-slate-400">{comment.createdAt}</span>
          </div>
          <p className="mt-1 whitespace-pre-wrap break-words text-[13px] leading-relaxed text-slate-700">{comment.content}</p>
        </div>
        <div className="mt-1 flex items-center gap-2 pl-2 text-[11px] font-semibold text-slate-500">
          <button type="button" onClick={onReply} className="hover:text-indigo-600">
            답글달기
          </button>
          <span className="text-slate-300">•</span>
          <button
            type="button"
            onClick={onLike}
            aria-pressed={liked}
            className={`flex items-center gap-1 ${liked ? "text-rose-500" : "hover:text-rose-500"}`}
          >
            <span aria-hidden>{liked ? "♥" : "♡"}</span>
            <span>{comment.likes || 0}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

function Composer({
  placeholder,
  onSubmit,
  busy,
  autoFocus,
  onCancel,
  compact,
}: {
  placeholder: string;
  onSubmit: (text: string) => Promise<void>;
  busy?: boolean;
  autoFocus?: boolean;
  onCancel?: () => void;
  compact?: boolean;
}) {
  const [text, setText] = useState("");
  const submit = async () => {
    const value = text.trim();
    if (!value || busy) return;
    await onSubmit(value);
    setText("");
  };
  return (
    <div className={`flex items-end gap-2 rounded-2xl border border-slate-200 bg-white ${compact ? "p-1.5" : "p-2"}`}>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value.slice(0, 1000))}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            void submit();
          }
        }}
        rows={1}
        autoFocus={autoFocus}
        placeholder={placeholder}
        className="max-h-32 min-h-[36px] flex-1 resize-none bg-transparent px-2 py-1.5 text-[13px] text-slate-800 outline-none placeholder:text-slate-400"
      />
      {onCancel && (
        <button type="button" onClick={onCancel} className="shrink-0 rounded-xl px-2.5 py-2 text-xs font-bold text-slate-400 hover:text-slate-600">
          취소
        </button>
      )}
      <button
        type="button"
        onClick={() => void submit()}
        disabled={!text.trim() || busy}
        className="shrink-0 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white disabled:bg-slate-200 disabled:text-slate-400"
      >
        {busy ? "등록 중" : "등록"}
      </button>
    </div>
  );
}

export function CommentThread({ comments, onAdd, onLike, likedIds, collapsible, busy, error }: ThreadProps) {
  const [open, setOpen] = useState(!collapsible);
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const total = countComments(comments);
  const name = commentAuthorName();
  const PREVIEW = 3;
  const visible = showAll ? comments : comments.slice(0, PREVIEW);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-2 text-xs font-bold text-indigo-600 hover:text-indigo-700"
      >
        {total > 0 ? `💬 댓글 ${total}개 보기` : "💬 댓글 달기"}
      </button>
    );
  }

  return (
    <div className="mt-3 space-y-3">
      {comments.length > PREVIEW && !showAll && (
        <button type="button" onClick={() => setShowAll(true)} className="text-xs font-bold text-slate-500 hover:text-slate-800">
          댓글 {comments.length - PREVIEW}개 더보기
        </button>
      )}

      {visible.map((comment) => (
        <div key={comment.id} className="space-y-2">
          <CommentBody
            comment={comment}
            liked={likedIds.has(comment.id)}
            onLike={() => onLike(comment.id, likedIds.has(comment.id))}
            onReply={() => setReplyTo(replyTo === comment.id ? null : comment.id)}
          />
          {(comment.replies?.length || replyTo === comment.id) && (
            <div className="ml-9 space-y-2 border-l-2 border-slate-100 pl-3">
              {comment.replies?.map((reply) => (
                <CommentBody
                  key={reply.id}
                  comment={reply}
                  liked={likedIds.has(reply.id)}
                  onLike={() => onLike(reply.id, likedIds.has(reply.id))}
                  onReply={() => setReplyTo(comment.id)}
                />
              ))}
              {replyTo === comment.id && (
                <Composer
                  compact
                  autoFocus
                  busy={busy}
                  placeholder={`${comment.author}님에게 답글 남기기`}
                  onCancel={() => setReplyTo(null)}
                  onSubmit={async (text) => {
                    await onAdd(text, comment.id);
                    setReplyTo(null);
                  }}
                />
              )}
            </div>
          )}
        </div>
      ))}

      {error && <p className="text-xs font-semibold text-rose-500">{error}</p>}

      <Composer
        busy={busy}
        placeholder={name ? `${name}(으)로 댓글 남기기` : "댓글 남기기"}
        onSubmit={(text) => onAdd(text)}
      />
    </div>
  );
}

/** 서버에 저장된 글(postId)의 댓글·답글을 주고받는 스레드. */
export function ServerCommentThread({
  postId,
  initialComments,
  collapsible,
  onCountChange,
}: {
  postId: string;
  initialComments?: CommunityComment[];
  collapsible?: boolean;
  onCountChange?: (count: number, comments: CommunityComment[]) => void;
}) {
  const [comments, setComments] = useState<CommunityComment[]>(initialComments || []);
  const [likedIds, setLikedIds] = useState<Set<string>>(() => new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setLikedIds(readLiked());
  }, []);

  const update = (next: CommunityComment[]) => {
    setComments(next);
    onCountChange?.(countComments(next), next);
  };

  const onAdd = async (content: string, parentId?: string) => {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(
        "/api/community",
        { method: "POST", ...partnerAuthFor({ action: "addComment", postId, parentId, content, author: commentAuthorName() || undefined }) },
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !Array.isArray(data.comments)) throw new Error(data.error || "댓글을 등록하지 못했어요.");
      update(data.comments);
    } catch (err) {
      setError(err instanceof Error ? err.message : "댓글을 등록하지 못했어요.");
      throw err;
    } finally {
      setBusy(false);
    }
  };

  const onLike = async (commentId: string, liked: boolean) => {
    const nextLiked = new Set(likedIds);
    if (liked) nextLiked.delete(commentId);
    else nextLiked.add(commentId);
    setLikedIds(nextLiked);
    writeLiked(nextLiked);
    try {
      const response = await fetch("/api/community", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "likeComment", postId, commentId, unlike: liked }),
      });
      const data = await response.json().catch(() => ({}));
      if (response.ok && Array.isArray(data.comments)) update(data.comments);
    } catch {
      /* 좋아요는 실패해도 다음에 다시 누르면 된다 */
    }
  };

  return (
    <CommentThread
      comments={comments}
      onAdd={async (content, parentId) => {
        try {
          await onAdd(content, parentId);
        } catch {
          /* 오류 문구는 스레드 아래에 보여 준다 */
        }
      }}
      onLike={onLike}
      likedIds={likedIds}
      collapsible={collapsible}
      busy={busy}
      error={error}
    />
  );
}

/** 이 브라우저에만 있는 글(예시 글·서버 저장 전 글)의 댓글. 바뀐 목록을 onChange로 돌려준다. */
export function LocalCommentThread({
  comments,
  onChange,
  collapsible,
}: {
  comments: CommunityComment[];
  onChange: (next: CommunityComment[]) => void;
  collapsible?: boolean;
}) {
  const [likedIds, setLikedIds] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    setLikedIds(readLiked());
  }, []);

  const onAdd = async (content: string, parentId?: string) => {
    const comment: CommunityComment = {
      id: `c_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      author: commentAuthorName() || "익명",
      badge: "회원",
      content,
      createdAt: "방금 전",
      likes: 0,
    };
    onChange(
      parentId
        ? comments.map((c) => (c.id === parentId ? { ...c, replies: [...(c.replies || []), comment] } : c))
        : [comment, ...comments],
    );
  };

  const onLike = (commentId: string, liked: boolean) => {
    const nextLiked = new Set(likedIds);
    if (liked) nextLiked.delete(commentId);
    else nextLiked.add(commentId);
    setLikedIds(nextLiked);
    writeLiked(nextLiked);
    const bump = (c: CommunityComment) => (c.id === commentId ? { ...c, likes: Math.max(0, (c.likes || 0) + (liked ? -1 : 1)) } : c);
    onChange(comments.map((c) => ({ ...bump(c), ...(c.replies ? { replies: c.replies.map(bump) } : {}) })));
  };

  return <CommentThread comments={comments} onAdd={onAdd} onLike={onLike} likedIds={likedIds} collapsible={collapsible} />;
}
