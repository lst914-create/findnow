"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

type Row = Record<string, unknown> & { id: string; status: string; role?: string; display_name?: string; title?: string; created_at?: string };
export default function AdminPartnersPage() {
  const [partners, setPartners] = useState<Row[]>([]);
  const [posts, setPosts] = useState<Row[]>([]);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState("");
  const load = useCallback(async () => {
    const response = await fetch("/api/admin/partners", { cache: "no-store" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "파트너 자료를 불러오지 못했습니다.");
    setPartners(data.partners || []); setPosts(data.posts || []);
  }, []);
  useEffect(() => { void load().catch((e: unknown) => setError(e instanceof Error ? e.message : "로그인이 필요합니다." )).finally(() => setReady(true)); }, [load]);
  async function review(kind: "profile" | "post", id: string, status: string, verified = false) {
    setBusy(id); setError("");
    try {
      const response = await fetch("/api/admin/partners", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, id, status, ...(kind === "profile" ? { verified } : {}) }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error || "검수 결과를 저장하지 못했습니다."); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "검수 결과를 저장하지 못했습니다."); }
    finally { setBusy(""); }
  }
  if (!ready) return <main className="p-8 text-slate-600">관리자 인증 확인 중…</main>;
  return <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900 sm:px-8"><div className="mx-auto max-w-5xl space-y-6">
    <header className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-sm font-bold text-blue-700">운영자 검수</p><h1 className="text-3xl font-black">파트너 신청·게시물 관리</h1><p className="mt-2 text-sm text-slate-600">공인중개사 자격과 사업자 정보를 확인한 뒤 승인하세요. 자동 공적 인증은 아직 연동되지 않았습니다.</p></div><Link href="/admin" className="rounded-xl border bg-white px-4 py-2 font-bold">운영 현황으로</Link></header>
    {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{error}{error.includes("인증") && <Link className="ml-2 underline" href="/admin">관리자 로그인</Link>}</div>}
    <section className="space-y-3"><h2 className="text-xl font-black">파트너 신청 ({partners.length})</h2>{partners.length ? partners.map((row) => <article key={row.id} className="rounded-2xl border bg-white p-5 shadow-sm"><div className="flex flex-wrap items-start justify-between gap-3"><div><span className="rounded-full bg-blue-50 px-2 py-1 text-xs font-bold text-blue-700">{row.role === "realtor" ? "공인중개사" : "로컬 파트너"}</span>{Number(row.duplicate_count) > 1 && <span className={`ml-2 rounded-full px-2 py-1 text-xs font-bold ${row.duplicate_original_id ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-700"}`}>{row.duplicate_original_id ? `중복 신청 · 먼저 들어온 신청 ${String(row.duplicate_original_id).slice(0, 8)}이 있음 (반려 권장)` : `같은 파트너 신청 ${String(row.duplicate_count)}건 중 원본`}</span>}<h3 className="mt-2 text-lg font-black">{row.display_name}</h3><p className="text-sm text-slate-600">담당 {String(row.owner_name)} · {String(row.region)} · {String(row.phone)} · {String(row.email)}</p><p className="mt-1 text-sm">{String(row.tagline)}</p><p className="mt-2 text-xs text-slate-500">등록번호 {String(row.license_number || row.business_number || "미입력")} · 심사 {row.status} · 이용 {String(row.membership_status || "inactive")} · {String(row.created_at || "")}</p></div><div className="flex flex-wrap gap-2"><button disabled={busy === row.id} onClick={() => void review("profile", row.id, "approved", true)} className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-bold text-white">승인·인증</button><button disabled={busy === row.id} onClick={() => void review("profile", row.id, "approved", false)} className="rounded-lg bg-blue-600 px-3 py-2 text-sm font-bold text-white">프로필 승인</button><button disabled={busy === row.id} onClick={() => void review("profile", row.id, "rejected")} className="rounded-lg border px-3 py-2 text-sm font-bold">반려</button><button disabled={busy === row.id} onClick={() => void fetch("/api/admin/partners", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "profile", id: row.id, membershipStatus: row.membership_status === "active" ? "inactive" : "active" }) }).then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.error); await load(); }).catch((e) => setError(e instanceof Error ? e.message : "이용 상태 변경 실패"))} className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-bold text-white">{row.membership_status === "active" ? "이용 중지" : "결제 확인·이용 활성"}</button></div></div></article>) : <p className="rounded-xl bg-white p-5 text-sm text-slate-500">접수된 신청이 없습니다.</p>}</section>
    <section className="space-y-3"><h2 className="text-xl font-black">콘텐츠 검수 ({posts.length})</h2>{posts.length ? posts.map((row) => <article key={row.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-white p-5"><div><span className="text-xs font-bold text-blue-700">{({ listing: "매물", coupon: "쿠폰", event: "이벤트", banner: "오픈 배너" } as Record<string, string>)[String(row.kind)] || String(row.kind)}{row.apartment_id ? ` · 단지 ${String(row.apartment_id)}` : ""}{row.ends_at ? ` · ~${String(row.ends_at).slice(0, 10)}` : ""}</span><h3 className="mt-1 font-black">{row.title}</h3><p className="text-sm text-slate-600">{String(row.region)} · {row.status}</p><p className="mt-1 text-sm">{String(row.body)}</p></div><div className="flex gap-2"><button disabled={busy === row.id} onClick={() => void review("post", row.id, "approved")} className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-bold text-white">공개 승인</button><button disabled={busy === row.id} onClick={() => void review("post", row.id, "rejected")} className="rounded-lg border px-3 py-2 text-sm font-bold">반려</button></div></article>) : <p className="rounded-xl bg-white p-5 text-sm text-slate-500">등록된 콘텐츠가 없습니다.</p>}</section>
  </div></main>;
}
