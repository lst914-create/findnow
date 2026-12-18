"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  INSIGHT_CATEGORIES,
  INSIGHT_IMAGE_PRESETS,
  type InsightArticle,
  type InsightCategory,
} from "@/data/insightArticles";

export default function AdminInsightsPage() {
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [adminId, setAdminId] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState("");

  const [customArticles, setCustomArticles] = useState<InsightArticle[]>([]);
  const [totalCount, setTotalCount] = useState<number>(12);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<InsightCategory>("실거래·시세");
  const [summary, setSummary] = useState("");
  const [imageUrl1, setImageUrl1] = useState(INSIGHT_IMAGE_PRESETS[0].src);
  const [imageCaption1, setImageCaption1] = useState("");
  const [imageUrl2, setImageUrl2] = useState(INSIGHT_IMAGE_PRESETS[7].src);
  const [imageCaption2, setImageCaption2] = useState("");
  const [keyTakeawaysText, setKeyTakeawaysText] = useState("");
  const [body, setBody] = useState("");
  const [keywordsText, setKeywordsText] = useState("");

  const loadInsights = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/insights", { cache: "no-store" });
      if (res.status === 401) {
        setAuthenticated(false);
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "글 목록을 불러오지 못했습니다.");
        return;
      }
      setCustomArticles(data.customArticles || []);
      setTotalCount(data.totalCount || 12);
      setError("");
    } catch {
      setError("서버와 통신하지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetch("/api/admin/auth", { cache: "no-store" })
      .then((res) => {
        setAuthenticated(res.ok);
        if (res.ok) void loadInsights();
      })
      .catch(() => setAuthenticated(false));
  }, [loadInsights]);

  const handleLogin = async (event: FormEvent) => {
    event.preventDefault();
    setAuthError("");
    const res = await fetch("/api/admin/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: adminId, password }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setAuthError(data.error || "로그인에 실패했습니다.");
      return;
    }
    setAuthenticated(true);
    setPassword("");
    void loadInsights();
  };

  const handleSubmitArticle = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setMessage("");
    setError("");
    try {
      const res = await fetch("/api/admin/insights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          category,
          summary,
          imageUrl1,
          imageCaption1,
          imageUrl2,
          imageCaption2,
          keyTakeawaysText,
          body,
          keywordsText,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "저장에 실패했습니다.");
        return;
      }
      setCustomArticles(data.customArticles || []);
      setMessage(`"${data.article?.title}" 글이 발행되었습니다.`);
      setTitle("");
      setSummary("");
      setImageCaption1("");
      setImageCaption2("");
      setKeyTakeawaysText("");
      setBody("");
      setKeywordsText("");
    } catch {
      setError("글 발행 중 네트워크 오류가 발생했습니다.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (slug: string, articleTitle: string) => {
    if (!confirm(`"${articleTitle}" 글을 삭제할까요?`)) return;
    setError("");
    setMessage("");
    try {
      const res = await fetch(
        `/api/admin/insights?slug=${encodeURIComponent(slug)}`,
        { method: "DELETE" }
      );
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "삭제에 실패했습니다.");
        return;
      }
      setCustomArticles(data.customArticles || []);
      setMessage(`"${articleTitle}" 글이 삭제되었습니다.`);
    } catch {
      setError("삭제 요청 중 오류가 발생했습니다.");
    }
  };

  if (authenticated === null) {
    return (
      <main className="min-h-screen bg-slate-50 p-10 text-center text-sm text-slate-500">
        관리자 세션을 확인하고 있습니다…
      </main>
    );
  }

  if (!authenticated) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-950 px-4">
        <form
          onSubmit={handleLogin}
          className="w-full max-w-md space-y-4 rounded-3xl bg-white p-8 shadow-2xl"
        >
          <p className="text-xs font-bold tracking-widest text-blue-600">
            FINDNOW ADMIN
          </p>
          <h1 className="text-2xl font-black text-slate-900">
            관리자 글쓰기 로그인
          </h1>
          <p className="text-sm text-slate-500">
            부동산 가이드·인사이트 작성은 관리자 인증 후 이용할 수 있습니다.
          </p>
          <input
            value={adminId}
            onChange={(e) => setAdminId(e.target.value)}
            placeholder="관리자 아이디"
            required
            className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm"
          />
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="비밀번호"
            required
            className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm"
          />
          {authError && (
            <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-600">
              {authError}
            </p>
          )}
          <button
            type="submit"
            className="w-full rounded-xl bg-slate-900 py-3 text-sm font-bold text-white"
          >
            로그인
          </button>
        </form>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900 sm:px-8">
      <div className="mx-auto max-w-5xl space-y-8">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-bold text-blue-600">
              찾아줘 · 관리자 콘텐츠 스튜디오
            </p>
            <h1 className="mt-1 text-3xl font-black">부동산 가이드 글 작성</h1>
            <p className="mt-1 text-sm text-slate-500">
              작성한 글은 즉시{" "}
              <Link href="/insights" className="font-bold text-blue-600 underline">
                /insights
              </Link>{" "}
              및 사이트맵에 반영됩니다. (현재 총 {totalCount}편 등록됨)
            </p>
          </div>
          <div className="flex gap-2">
            <Link
              href="/insights"
              target="_blank"
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-800"
            >
              가이드 페이지 보기 ↗
            </Link>
            <Link
              href="/admin"
              className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-bold text-white"
            >
              운영 콘솔로 돌아가기
            </Link>
          </div>
        </header>

        {message && (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold text-emerald-800">
            {message}
          </div>
        )}
        {error && (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-semibold text-rose-700">
            {error}
          </div>
        )}

        <form
          onSubmit={handleSubmitArticle}
          className="space-y-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8"
        >
          <div className="grid gap-4 sm:grid-cols-[1fr_220px]">
            <div>
              <label className="block text-xs font-extrabold text-slate-700">
                제목 *
              </label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                placeholder="예: 2026년 남양주 다산·왕숙 실거래가 흐름과 입주 체크포인트"
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-4 py-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-extrabold text-slate-700">
                카테고리 *
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as InsightCategory)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm font-semibold"
              >
                {INSIGHT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-extrabold text-slate-700">
              요약 (2~3문장) *
            </label>
            <textarea
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              required
              rows={2}
              placeholder="목록 카드와 글 상단에 표시될 핵심 요약을 입력하세요."
              className="mt-1.5 w-full rounded-xl border border-slate-200 px-4 py-3 text-sm"
            />
          </div>

          <div className="grid gap-4 rounded-2xl border border-slate-100 bg-slate-50 p-4 sm:grid-cols-2">
            <div className="space-y-2">
              <label className="block text-xs font-extrabold text-slate-700">
                사진 1 (대표 이미지)
              </label>
              <select
                value={imageUrl1}
                onChange={(e) => setImageUrl1(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
              >
                {INSIGHT_IMAGE_PRESETS.map((preset) => (
                  <option key={preset.src} value={preset.src}>
                    {preset.label}
                  </option>
                ))}
              </select>
              <input
                value={imageUrl1}
                onChange={(e) => setImageUrl1(e.target.value)}
                placeholder="직접 이미지 URL 입력도 가능 (https://...)"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
              />
              <input
                value={imageCaption1}
                onChange={(e) => setImageCaption1(e.target.value)}
                placeholder="사진 1 설명 문구 (선택)"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
              />
            </div>
            <div className="space-y-2">
              <label className="block text-xs font-extrabold text-slate-700">
                사진 2 (본문 중간 이미지)
              </label>
              <select
                value={imageUrl2}
                onChange={(e) => setImageUrl2(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
              >
                <option value="">사용 안 함</option>
                {INSIGHT_IMAGE_PRESETS.map((preset) => (
                  <option key={preset.src} value={preset.src}>
                    {preset.label}
                  </option>
                ))}
              </select>
              <input
                value={imageUrl2}
                onChange={(e) => setImageUrl2(e.target.value)}
                placeholder="직접 이미지 URL 입력도 가능 (https://...)"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
              />
              <input
                value={imageCaption2}
                onChange={(e) => setImageCaption2(e.target.value)}
                placeholder="사진 2 설명 문구 (선택)"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-extrabold text-slate-700">
              핵심 요약 포인트 (줄바꿈으로 구분)
            </label>
            <textarea
              value={keyTakeawaysText}
              onChange={(e) => setKeyTakeawaysText(e.target.value)}
              rows={3}
              placeholder={"첫 번째 핵심 포인트를 입력하세요.\n두 번째 핵심 포인트를 입력하세요."}
              className="mt-1.5 w-full rounded-xl border border-slate-200 px-4 py-3 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-extrabold text-slate-700">
              본문 내용 *{" "}
              <span className="font-normal text-slate-400">
                (## 로 소제목 구분, - 로 글머리 기호 작성)
              </span>
            </label>
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              required
              rows={12}
              placeholder={
                "## 1. 첫 번째 소제목\n본문 문단을 입력하세요.\n\n## 2. 두 번째 소제목\n핵심 내용을 작성하세요.\n- 체크포인트 1\n- 체크포인트 2"
              }
              className="mt-1.5 w-full rounded-xl border border-slate-200 px-4 py-3 text-sm leading-relaxed"
            />
          </div>

          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-[260px] flex-1">
              <label className="block text-xs font-extrabold text-slate-700">
                검색 키워드 (쉼표로 구분, 선택)
              </label>
              <input
                value={keywordsText}
                onChange={(e) => setKeywordsText(e.target.value)}
                placeholder="예: 다산신도시, 왕숙지구, 실거래가"
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-blue-600 px-6 py-3 text-sm font-extrabold text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
            >
              {saving ? "발행 중…" : "가이드 글 발행하기"}
            </button>
          </div>
        </form>

        <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-black">
              관리자가 직접 작성한 글 ({customArticles.length}편)
            </h2>
            <button
              type="button"
              onClick={() => void loadInsights()}
              disabled={loading}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-600"
            >
              {loading ? "불러오는 중…" : "새로고침"}
            </button>
          </div>

          {customArticles.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500">
              아직 관리자가 직접 작성한 글이 없습니다. 위 양식에서 첫 글을 작성해 보세요!
            </p>
          ) : (
            <div className="mt-4 divide-y divide-slate-100">
              {customArticles.map((article) => (
                <div
                  key={article.slug}
                  className="flex flex-wrap items-center justify-between gap-3 py-3.5"
                >
                  <div>
                    <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-blue-700">
                      {article.category}
                    </span>
                    <Link
                      href={`/insights/${article.slug}`}
                      target="_blank"
                      className="ml-2 text-sm font-extrabold text-slate-900 hover:text-blue-600"
                    >
                      {article.title} ↗
                    </Link>
                    <p className="mt-1 text-xs text-slate-400">
                      {article.updatedAt} · /insights/{article.slug}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDelete(article.slug, article.title)}
                    className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100"
                  >
                    삭제
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
