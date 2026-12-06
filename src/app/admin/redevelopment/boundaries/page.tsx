"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

type Zone = { id: string; name: string; district: string; type: string };
type MatchRecord = { id: string; tileKey: string; layerId: string; layerName: string; sourceFeatureId: string | null; sourceName: string; sourceAttributes: Record<string, string>; geometryHash: string; centroid: { lat: number; lng: number } | null; candidateZoneIds: string[]; autoMatchStatus: string; matchedZoneId: string | null; reviewStatus: "needs_review" | "confirmed" | "rejected"; firstSeenAt: string; lastSeenAt: string; reviewedAt: string | null };
type ResponseData = { loaded?: boolean; completeness?: string; total?: number; counts?: Record<string, number>; records?: MatchRecord[]; zones?: Zone[]; error?: string };

const label: Record<string, string> = { needs_review: "검수 대기", confirmed: "확정 연결", rejected: "사업 아님/제외", matched: "자동 후보 일치", ambiguous: "자동 후보 중복", unmatched: "자동 후보 없음" };

export default function RedevelopmentBoundaryReviewPage() {
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [data, setData] = useState<ResponseData | null>(null);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("needs_review");
  const [selected, setSelected] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [busyId, setBusyId] = useState("");

  const load = useCallback(async () => {
    const params = new URLSearchParams({ q: query, status, pageSize: "100" });
    const response = await fetch(`/api/admin/redevelopment/boundary-matches?${params}`, { cache: "no-store" });
    const result = await response.json() as ResponseData;
    if (response.status === 401) { setAuthenticated(false); return; }
    if (!response.ok) throw new Error(result.error || "경계 매칭 원장을 불러오지 못했습니다.");
    setData(result); setAuthenticated(true);
    setSelected((old) => Object.fromEntries((result.records || []).map((record) => [record.id, old[record.id] || record.matchedZoneId || record.candidateZoneIds[0] || ""])));
  }, [query, status]);

  useEffect(() => { fetch("/api/admin/auth", { cache: "no-store" }).then((response) => { setAuthenticated(response.ok); if (response.ok) void load().catch((error) => setMessage(error.message)); }).catch(() => setAuthenticated(false)); }, [load]);

  async function review(record: MatchRecord, reviewStatus: MatchRecord["reviewStatus"]) {
    setBusyId(record.id); setMessage("");
    try {
      const response = await fetch("/api/admin/redevelopment/boundary-matches", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: record.id, tileKey: record.tileKey, reviewStatus, matchedZoneId: reviewStatus === "confirmed" ? selected[record.id] : null }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "검수 결과를 저장하지 못했습니다.");
      setMessage(`${record.sourceName}: ${label[reviewStatus]}로 저장했습니다.`);
      await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : "검수 결과를 저장하지 못했습니다."); }
    finally { setBusyId(""); }
  }

  if (authenticated === null) return <main className="min-h-screen bg-slate-50 p-8 text-slate-600">관리자 인증 확인 중…</main>;
  if (!authenticated) return <main className="min-h-screen bg-slate-50 p-8 text-slate-700"><section className="mx-auto max-w-xl rounded-2xl border bg-white p-7"><h1 className="text-xl font-black">관리자 로그인이 필요합니다</h1><p className="mt-2 text-sm">경계 원장은 관리자 화면에서 로그인한 뒤 열 수 있습니다.</p><Link href="/admin" className="mt-4 inline-block rounded-lg bg-slate-900 px-4 py-2 text-sm font-bold text-white">관리자 로그인 →</Link></section></main>;

  return <main className="min-h-screen bg-slate-50 px-4 py-6 text-slate-900 sm:px-8"><div className="mx-auto max-w-7xl space-y-5">
    <header className="flex flex-wrap items-center justify-between gap-3"><div><Link href="/admin" className="text-sm font-bold text-blue-700">← 관리자 대시보드</Link><p className="mt-4 text-xs font-bold uppercase tracking-widest text-teal-700">R2 · boundary crosswalk</p><h1 className="mt-1 text-2xl font-black">정비구역 경계 매칭 원장</h1></div><Link href="/redevelopment" target="_blank" className="rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-bold text-white">관리자 로그인 상태로 지도 관측 ↗</Link></header>
    <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950">{data?.completeness || "관리자 계정으로 지도를 열어 VWorld가 조회된 범위만 저장합니다."} 우선 관리자로 재개발 지도를 열고 목표 지역까지 이동·확대하면 해당 경계가 원장에 관측 자료로 쌓입니다. 자동 후보는 확정 자료가 아니며, 운영자 검수 후 지도 선택에 반영됩니다.</div>
    <section className="grid gap-3 sm:grid-cols-4">{[["관측 경계", data?.total], ["검수 대기", data?.counts?.needs_review], ["확정 연결", data?.counts?.confirmed], ["제외", data?.counts?.rejected]].map(([title, value]) => <div key={String(title)} className="rounded-2xl border bg-white p-4"><p className="text-xs text-slate-500">{title}</p><p className="mt-1 text-2xl font-black">{Number(value || 0).toLocaleString()}</p></div>)}</section>
    <section className="rounded-2xl border bg-white p-4 sm:p-6"><form className="flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); void load().catch((error) => setMessage(error.message)); }}><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="구역명·속성 검색" className="min-w-56 flex-1 rounded-xl border px-3 py-2.5 text-sm" /><select value={status} onChange={(event) => setStatus(event.target.value)} className="rounded-xl border px-3 py-2.5 text-sm"><option value="needs_review">검수 대기</option><option value="confirmed">확정 연결</option><option value="rejected">제외</option><option value="all">전체</option></select><button className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white">조회</button></form>
    {message && <p role="status" className="mt-3 rounded-lg bg-blue-50 p-3 text-sm text-blue-900">{message}</p>}
    <div className="mt-4 space-y-3">{data?.records?.length ? data.records.map((record) => <article key={record.id} className="rounded-2xl border border-slate-200 p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><div className="flex flex-wrap gap-2"><span className="rounded-full bg-teal-50 px-2.5 py-1 text-xs font-bold text-teal-800">{record.layerName} · {record.layerId}</span><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold">{label[record.reviewStatus]}</span><span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-800">자동: {label[record.autoMatchStatus]}</span></div><h2 className="mt-2 text-lg font-black">{record.sourceName}</h2><p className="mt-1 text-xs text-slate-500">{record.centroid ? `${record.centroid.lat.toFixed(5)}, ${record.centroid.lng.toFixed(5)}` : "좌표 없음"} · 처음 {new Date(record.firstSeenAt).toLocaleString("ko-KR")} · 마지막 확인 {new Date(record.lastSeenAt).toLocaleString("ko-KR")}</p>{Object.keys(record.sourceAttributes).length > 0 && <p className="mt-2 break-words text-xs leading-5 text-slate-600">{Object.entries(record.sourceAttributes).slice(0, 8).map(([key, value]) => `${key}: ${value}`).join(" · ")}</p>}</div><span className="font-mono text-[10px] text-slate-400">{record.id.slice(0, 12)}</span></div>
      <div className="mt-3 flex flex-wrap gap-2"><select value={selected[record.id] || ""} onChange={(event) => setSelected((old) => ({ ...old, [record.id]: event.target.value }))} className="min-w-64 flex-1 rounded-xl border px-3 py-2 text-sm"><option value="">연결할 기존 사업 선택</option>{(data.zones || []).map((zone) => <option key={zone.id} value={zone.id}>[{zone.district}] {zone.name} · {zone.type}</option>)}</select><button type="button" disabled={busyId === record.id || !selected[record.id]} onClick={() => void review(record, "confirmed")} className="rounded-xl bg-emerald-700 px-3 py-2 text-sm font-bold text-white disabled:opacity-40">연결 확정</button><button type="button" disabled={busyId === record.id} onClick={() => void review(record, "rejected")} className="rounded-xl border border-rose-200 px-3 py-2 text-sm font-bold text-rose-700 disabled:opacity-40">사업 경계 아님</button><button type="button" disabled={busyId === record.id} onClick={() => void review(record, "needs_review")} className="rounded-xl border px-3 py-2 text-sm font-bold text-slate-600 disabled:opacity-40">검수 대기로 되돌림</button></div>
    </article>) : <p className="rounded-xl bg-slate-50 p-8 text-center text-sm text-slate-500">이 조건의 경계 자료가 없습니다. 관리자 로그인 상태로 지도에서 해당 지역을 먼저 열어 관측 정보를 적재해 주세요.</p>}</div></section>
  </div></main>;
}
