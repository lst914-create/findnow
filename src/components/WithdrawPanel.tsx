"use client";

import { useState } from "react";
import type { UserProfile } from "@/types/auth";
import { saveStoredUser } from "@/lib/authStore";
import { refreshMembership } from "@/lib/membershipClient";

const REASONS = ["자주 이용하지 않아요", "원하는 정보가 부족해요", "다른 서비스를 이용해요", "개인정보가 걱정돼요", "기타"];
const CONFIRM_TEXT = "탈퇴합니다";

/** 이 브라우저에 남은 찾아줘 데이터(관심 목록, 청약 진단 등)를 지운다. 방문 통계용 익명 ID는 남긴다. */
function clearLocalData() {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key && (key.startsWith("chajwo") || key.startsWith("findnow")) && key !== "findnow_vid") keys.push(key);
    }
    keys.forEach((key) => localStorage.removeItem(key));
    sessionStorage.clear();
  } catch {
    /* 저장소를 쓸 수 없는 브라우저 */
  }
}

export default function WithdrawPanel({
  user,
  hasPaidMembership,
  onCancel,
  onDone,
}: {
  user: UserProfile;
  hasPaidMembership: boolean;
  onCancel: () => void;
  onDone: () => void;
}) {
  const isEmail = user.provider === "email";
  const [reason, setReason] = useState("");
  const [password, setPassword] = useState("");
  const [confirmText, setConfirmText] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const ready = agreed && !busy && (isEmail ? password.length > 0 : confirmText.trim() === CONFIRM_TEXT);

  const submit = async () => {
    if (!ready) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/auth/withdraw", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: isEmail ? password : undefined, confirm: isEmail ? undefined : confirmText, reason: reason || undefined }),
      });
      const result = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!response.ok || !result.ok) {
        setError(result.error || "탈퇴 처리에 실패했습니다. 잠시 뒤 다시 시도해 주세요.");
        return;
      }
      setDone(true);
    } catch {
      setError("네트워크 문제로 탈퇴하지 못했습니다. 연결을 확인한 뒤 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  };

  const finish = async () => {
    clearLocalData();
    saveStoredUser(null);
    await refreshMembership().catch(() => undefined);
    onDone();
  };

  if (done) {
    return (
      <div className="space-y-5 py-4 text-center">
        <p className="text-4xl">👋</p>
        <div>
          <p className="text-lg font-black text-slate-900 dark:text-white">탈퇴가 완료됐어요</p>
          <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            그동안 찾아줘를 이용해 주셔서 감사합니다.
            <br />
            같은 {isEmail ? "이메일" : "계정"}로 언제든 다시 가입할 수 있어요.
          </p>
        </div>
        <button
          type="button"
          onClick={finish}
          className="w-full rounded-2xl bg-slate-900 py-3.5 text-sm font-black text-white hover:bg-slate-800"
        >
          확인
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-[13px] leading-relaxed text-rose-950 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-100">
        <p className="font-black">탈퇴하기 전에 꼭 확인해 주세요</p>
        <ul className="mt-2 list-disc space-y-1.5 pl-4">
          <li>
            이름, 이메일, 연락처, 프로필 사진, 비밀번호가 <b>바로 삭제</b>되고 되돌릴 수 없어요.
          </li>
          <li>이 기기에 저장된 관심 단지, 최근 본 단지, 청약 진단 결과도 함께 지워져요.</li>
          <li>커뮤니티·단지 이야기에 남긴 글과 댓글은 자동으로 지워지지 않아요. 지우고 싶은 글이 있으면 고객센터로 요청해 주세요.</li>
          {hasPaidMembership ? (
            <li>
              <b>이용 중이거나 신청한 유료 멤버십이 있어요.</b> 탈퇴하면 남은 이용 기간을 쓸 수 없어요. 환불이 필요하면 탈퇴 전에 사이트 맨 아래 <b>고객센터</b>로 먼저 문의해 주세요.
            </li>
          ) : null}
          <li>결제 기록은 전자상거래법에 따라 5년 동안 분리 보관한 뒤 삭제해요.</li>
          {!isEmail && <li>{user.provider === "kakao" ? "카카오" : "네이버"} 계정의 앱 연결은 해당 서비스의 설정에서 직접 끊을 수 있어요.</li>}
        </ul>
      </div>

      <label className="block">
        <span className="text-sm font-bold text-slate-800 dark:text-slate-100">탈퇴하는 이유 (선택)</span>
        <select
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-800"
        >
          <option value="">선택하지 않음</option>
          {REASONS.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
      </label>

      {isEmail ? (
        <label className="block">
          <span className="text-sm font-bold text-slate-800 dark:text-slate-100">비밀번호 확인</span>
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="로그인 비밀번호"
            className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-800"
          />
        </label>
      ) : (
        <label className="block">
          <span className="text-sm font-bold text-slate-800 dark:text-slate-100">
            확인을 위해 <b className="text-rose-600">{CONFIRM_TEXT}</b>를 입력해 주세요
          </span>
          <input
            value={confirmText}
            onChange={(event) => setConfirmText(event.target.value)}
            placeholder={CONFIRM_TEXT}
            className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-800"
          />
        </label>
      )}

      <label className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-200">
        <input type="checkbox" checked={agreed} onChange={(event) => setAgreed(event.target.checked)} className="mt-0.5 h-4 w-4" />
        <span>위 안내를 모두 확인했고, 탈퇴에 동의해요.</span>
      </label>

      {error && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm font-bold text-rose-700">{error}</p>}

      <div className="flex gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="flex-1 rounded-2xl bg-slate-100 py-3.5 text-sm font-bold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
        >
          취소
        </button>
        <button
          type="button"
          onClick={submit}
          disabled={!ready}
          className="flex-1 rounded-2xl bg-rose-600 py-3.5 text-sm font-black text-white hover:bg-rose-500 disabled:cursor-not-allowed disabled:bg-rose-300"
        >
          {busy ? "처리 중..." : "회원 탈퇴"}
        </button>
      </div>
    </div>
  );
}
