"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";

type LoginEvent = { at: string; ok: boolean; adminId: string; ip: string; device: string; reason?: string };
const panel = "rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6";
const input = "mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100";

/** 관리자 아이디·비밀번호 변경과 최근 로그인 이력. */
export default function AdminSecurity({ onChanged }: { onChanged?: (adminId: string) => void }) {
  const [adminId, setAdminId] = useState("");
  const [history, setHistory] = useState<LoginEvent[]>([]);
  const [form, setForm] = useState({ currentPassword: "", newId: "", newPassword: "", confirmPassword: "" });
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [failures24h, setFailures24h] = useState(0);

  const load = useCallback(async () => {
    const response = await fetch("/api/admin/auth?history=1", { cache: "no-store" });
    if (!response.ok) return;
    const body = await response.json();
    const rows: LoginEvent[] = body.history || [];
    setAdminId(body.adminId || ""); setHistory(rows);
    setFailures24h(rows.filter((h) => !h.ok && Date.now() - Date.parse(h.at) < 86400000).length);
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setMessage(null);
    if (form.newPassword && form.newPassword !== form.confirmPassword) { setMessage({ ok: false, text: "새 비밀번호 확인이 일치하지 않습니다." }); return; }
    setSaving(true);
    try {
      const response = await fetch("/api/admin/auth", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
      const body = await response.json();
      if (!response.ok) { setMessage({ ok: false, text: body.error || "변경하지 못했습니다." }); return; }
      setMessage({ ok: true, text: "변경했습니다. 다른 기기에 열려 있던 관리자 화면은 다시 로그인해야 합니다." });
      setForm({ currentPassword: "", newId: "", newPassword: "", confirmPassword: "" });
      onChanged?.(body.adminId);
      void load();
    } finally { setSaving(false); }
  }

  const lastOk = history.find((h) => h.ok && !h.reason);

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
      <form onSubmit={submit} className={`${panel} space-y-4`}>
        <div>
          <h2 className="text-lg font-black">관리자 계정</h2>
          <p className="mt-1 text-xs text-slate-500">현재 아이디 <b className="text-slate-900">{adminId || "…"}</b> · 비밀번호는 암호화(scrypt)해 Cloudflare R2에만 저장됩니다.</p>
        </div>
        <label className="block text-sm font-semibold text-slate-700">현재 비밀번호 <span className="text-rose-500">*</span>
          <input type="password" required autoComplete="current-password" value={form.currentPassword} onChange={(e) => setForm({ ...form, currentPassword: e.target.value })} className={input} />
        </label>
        <label className="block text-sm font-semibold text-slate-700">새 아이디 <span className="text-xs font-normal text-slate-400">(바꿀 때만 · 영문·숫자·_.- 4~32자)</span>
          <input autoComplete="username" value={form.newId} placeholder={adminId} onChange={(e) => setForm({ ...form, newId: e.target.value })} className={input} />
        </label>
        <label className="block text-sm font-semibold text-slate-700">새 비밀번호 <span className="text-xs font-normal text-slate-400">(바꿀 때만 · 10자 이상, 두 종류 이상 섞기)</span>
          <input type="password" autoComplete="new-password" value={form.newPassword} onChange={(e) => setForm({ ...form, newPassword: e.target.value })} className={input} />
        </label>
        <label className="block text-sm font-semibold text-slate-700">새 비밀번호 확인
          <input type="password" autoComplete="new-password" value={form.confirmPassword} onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })} className={input} />
        </label>
        {message && <p role="alert" className={`rounded-xl px-3 py-2 text-sm font-semibold ${message.ok ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-700"}`}>{message.text}</p>}
        <button disabled={saving} className="w-full rounded-xl bg-slate-900 px-4 py-3 text-sm font-bold text-white disabled:opacity-50">{saving ? "저장 중…" : "계정 정보 변경"}</button>
        <ul className="space-y-1 rounded-2xl bg-slate-50 p-4 text-[11px] leading-relaxed text-slate-500">
          <li>· 같은 접속지에서 15분 안에 5번 틀리면 15분 동안 로그인이 잠깁니다.</li>
          <li>· 로그인 세션은 8시간 뒤 자동으로 끝납니다.</li>
          <li>· 바꾸면 서명 키도 새로 만들어 다른 기기의 관리자 세션이 모두 끊깁니다.</li>
        </ul>
      </form>

      <section className={panel}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-black">최근 로그인 기록</h2>
          <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${failures24h >= 3 ? "bg-rose-100 text-rose-700" : "bg-slate-100 text-slate-600"}`}>24시간 실패 {failures24h}회</span>
        </div>
        {lastOk && <p className="mt-1 text-xs text-slate-500">마지막 로그인: {new Date(lastOk.at).toLocaleString("ko-KR")} · {lastOk.device} · {lastOk.ip}</p>}
        <div className="mt-4 max-h-[420px] overflow-auto">
          {history.length ? (
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-white text-xs text-slate-500"><tr><th className="py-2 text-left">시각</th><th className="py-2 text-left">결과</th><th className="py-2 text-left">기기 · 접속지</th></tr></thead>
              <tbody>
                {history.slice(0, 50).map((h) => (
                  <tr key={h.at + h.ip} className="border-t border-slate-100">
                    <td className="whitespace-nowrap py-2 pr-3 tabular-nums text-slate-600">{new Date(h.at).toLocaleString("ko-KR", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })}</td>
                    <td className="py-2 pr-3"><span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${h.ok ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>{h.ok ? (h.reason || "로그인") : "실패"}</span>{!h.ok && <span className="ml-1.5 text-[11px] text-slate-400">{h.adminId}</span>}</td>
                    <td className="py-2 text-xs text-slate-500">{h.device} · {h.ip}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="py-8 text-center text-sm text-slate-400">이번 배포부터 로그인 기록이 쌓입니다.</p>}
        </div>
        <p className="mt-3 text-[11px] text-slate-400">접속지는 IP 앞 두 자리만 남기고 가립니다.</p>
      </section>
    </div>
  );
}
