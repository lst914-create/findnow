"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AdminHeader } from "@/components/admin/AdminShell";
import { ISSUE_KINDS, RESULT_LABEL, type Brief, type Issue, type IssueKind } from "@/lib/renewalAuditTypes";
import type { Decision } from "@/lib/renewalManual";
import { renewalType, renewalTypes } from "@/lib/renewalTypes";

const STAGES = ["기본계획수립", "정비구역지정", "추진위원회승인", "조합설립인가", "건축심의", "사업시행인가", "관리처분인가", "이주철거", "착공", "일반분양", "준공", "해제"];
const HELP: Record<IssueKind, string> = {
  behind: "공식 자료의 단계가 우리보다 앞서 있습니다. 근거를 확인하고 공식 단계로 고치세요.",
  ahead: "우리 단계가 공식 자료보다 앞서 있습니다. 최근 고시로 바뀐 것이면 맞음, 아니면 고치세요.",
  nostage: "구역 도면은 있지만 구역 지정 뒤 어디까지 진행됐는지 알려 주는 공식 자료가 없는 사업입니다. 사이트에는 정비구역지정으로 나오고 이후 단계는 확인되지 않았다고 적습니다.",
  missing: "재개발닷컴 지역 목록에는 있지만 정부·지자체 공식 목록에는 없는 이름입니다. 대부분 역 주변·시장·개별 지번처럼 아직 사업으로 등록되지 않은 후보지입니다. 공식 자료가 나온 곳만 추가하세요.",
  match: "이름이 비슷한 사업이 우리 자료에 있습니다. 같은 사업이면 골라 연결하세요.",
  nolocation: "지도에 표시할 위치가 없는 사업입니다. 동과 지번을 넣으면 지도에 나옵니다.",
};
type Data = {
  summary: Record<IssueKind, { open: number; hold: number }>; provinces: Record<string, number>; total: number; page: number; pages: number;
  projects: number; done: number; rows: Issue[]; history: ({ key: string } & Decision)[];
};
type Send = (key: string, body: Record<string, unknown>) => Promise<string>;

const field = "h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-base sm:text-sm";
const plain = "min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 disabled:opacity-50";
const strong = "min-h-10 rounded-lg bg-blue-700 px-3 text-sm font-bold text-white disabled:opacity-50";

export default function RedevelopmentAuditPage() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [kind, setKind] = useState<IssueKind>("behind");
  const [state, setState] = useState<"open" | "hold">("open");
  const [province, setProvince] = useState("");
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/admin/redevelopment/audit?${new URLSearchParams({ kind, state, province, q: query, page: String(page) })}`, { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      setData(body); setError("");
    } catch (e) { setError(e instanceof Error && e.message ? e.message : "불러오지 못했습니다."); }
  }, [kind, state, province, query, page]);
  useEffect(() => { const timer = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(timer); }, [load]);

  const send: Send = async (key, body) => {
    const response = await fetch("/api/admin/redevelopment/audit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key, ...body }) }).catch(() => null);
    const result = (await response?.json().catch(() => null)) as { error?: string } | null;
    if (!response?.ok) return result?.error || "저장하지 못했습니다.";
    setNotice(body.action === "undo" ? "되돌렸습니다." : "저장했습니다. 사이트에는 몇 분 안에 반영됩니다.");
    await load();
    return "";
  };
  const pick = (next: IssueKind) => { setKind(next); setProvince(""); setPage(1); };
  const left = data ? Object.values(data.summary).reduce((s, x) => s + x.open, 0) : 0;

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-5 text-slate-900 sm:px-6">
      <div className="mx-auto max-w-4xl space-y-4">
        <AdminHeader title="재개발 자료 대조" desc={data ? <>사업 {data.projects.toLocaleString()}개를 대조했습니다. 확인할 항목 <b>{left.toLocaleString()}건</b>, 처리한 항목 {data.done.toLocaleString()}건입니다.</> : undefined} />
        {error && <p role="alert" className="rounded-xl bg-rose-50 p-4 text-sm text-rose-800">{error}{error.includes("인증") && <Link href="/admin" className="ml-2 underline">관리자 로그인</Link>}</p>}
        {!data && !error && <div className="h-64 animate-pulse rounded-2xl bg-slate-200/60" />}

        {data && <>
          <div data-flat className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {(Object.keys(ISSUE_KINDS) as IssueKind[]).map((k) => (
              <button key={k} type="button" onClick={() => pick(k)} aria-pressed={kind === k} className={`flex min-h-12 items-center justify-between gap-2 rounded-xl border px-3 text-left text-sm font-semibold ${kind === k ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-700"}`}>
                <span>{ISSUE_KINDS[k]}</span><b className="tabular-nums">{data.summary[k][state].toLocaleString()}</b>
              </button>
            ))}
          </div>
          <p className="text-sm leading-6 text-slate-600">{HELP[kind]}</p>

          <form className="grid grid-cols-2 gap-2 sm:grid-cols-4" onSubmit={(e) => { e.preventDefault(); setQuery(q); setPage(1); }}>
            <select aria-label="지역" className={field} value={province} onChange={(e) => { setProvince(e.target.value); setPage(1); }}>
              <option value="">전체 지역</option>
              {Object.entries(data.provinces).sort((a, b) => b[1] - a[1]).map(([p, count]) => <option key={p} value={p}>{p} {count}</option>)}
            </select>
            <select aria-label="처리 상태" className={field} value={state} onChange={(e) => { setState(e.target.value as "open" | "hold"); setPage(1); }}>
              <option value="open">확인할 항목</option><option value="hold">나중에 볼 항목</option>
            </select>
            <div className="col-span-2 flex gap-2"><input aria-label="구역 검색" className={field} value={q} onChange={(e) => setQ(e.target.value)} placeholder="구·구역 이름·지번" /><button className={`${plain} shrink-0`}>검색</button></div>
          </form>
          {notice && <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">{notice}</p>}

          <section className="space-y-3">
            {data.rows.map((issue) => <IssueCard key={issue.key + issue.sig} issue={issue} send={send} />)}
            {!data.rows.length && <p className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-600">{state === "open" ? "확인할 항목이 없습니다." : "나중에 볼 항목이 없습니다."}</p>}
          </section>
          {data.pages > 1 && (
            <nav aria-label="쪽 이동" className="flex items-center justify-center gap-4 text-sm font-semibold">
              <button type="button" className={plain} disabled={page <= 1} onClick={() => setPage(page - 1)}>이전</button>
              <span className="tabular-nums">{data.page} / {data.pages}</span>
              <button type="button" className={plain} disabled={page >= data.pages} onClick={() => setPage(page + 1)}>다음</button>
            </nav>
          )}

          {data.history.length > 0 && (
            <details className="rounded-2xl border border-slate-200 bg-white p-4">
              <summary className="cursor-pointer text-base font-black">최근 처리한 항목</summary>
              <ul className="mt-2 divide-y divide-slate-100 text-sm">
                {data.history.map((h) => (
                  <li key={h.key} className="flex items-center gap-3 py-2">
                    <div className="min-w-0 flex-1"><p className="font-semibold">{h.title}</p><p className="break-words text-xs text-slate-600">{RESULT_LABEL[h.result]} · {h.at.slice(0, 10)}{h.note ? ` · ${h.note}` : ""}</p></div>
                    <button type="button" className={`${plain} shrink-0`} onClick={async () => { const failed = await send(h.key, { action: "undo" }); if (failed) setError(failed); }}>되돌리기</button>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>}
      </div>
    </main>
  );
}

function IssueCard({ issue, send }: { issue: Issue; send: Send }) {
  const p = issue.project;
  const from = issue.suggestFrom;
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [name, setName] = useState(p?.name || issue.name.replace(/^\(가\)/, ""));
  const [type, setType] = useState<string>(p ? "" : "재개발");
  const [stage, setStage] = useState("");
  const [address, setAddress] = useState(p?.address || "");
  const [basis, setBasis] = useState("");
  const [find, setFind] = useState("");
  const [found, setFound] = useState<(Brief & { district?: string })[] | null>(null);

  const run = async (body: Record<string, unknown>) => {
    setBusy(true); setError("");
    const failed = await send(issue.key, body);
    setBusy(false);
    if (failed) setError(failed);
  };
  const search = async () => {
    const response = await fetch(`/api/admin/redevelopment/audit?${new URLSearchParams({ find })}`, { cache: "no-store" }).catch(() => null);
    setFound(response?.ok ? (await response.json()).projects : []);
  };
  const choices = found ?? issue.options ?? [];

  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-4 text-sm">
      <p className="text-xs font-semibold text-slate-600">{issue.province} {issue.district}{p ? ` · ${renewalType(p.type)}` : ""}</p>
      <h2 className="text-base font-black">{issue.name}</h2>
      {p?.address && <p className="text-slate-600">{p.address}</p>}

      {p && issue.kind !== "nolocation" && (
        <dl className="mt-2 divide-y divide-slate-100 rounded-xl bg-slate-50 px-3 [&>div]:flex [&>div]:justify-between [&>div]:gap-3 [&>div]:py-2">
          <div><dt className="text-slate-600">찾아줘</dt><dd className="font-bold">{p.stage || "비어 있음"}</dd></div>
          {issue.reports?.map((r, i) => (
            <div key={i}><dt className="text-slate-600">{r.link.startsWith("https://") ? <a href={r.link} target="_blank" rel="noreferrer" className="text-blue-700 underline">{r.label}</a> : r.label}</dt><dd className="text-right font-bold">{r.stage}{r.date && <span className="ml-1.5 font-normal text-slate-600">{r.date}</span>}</dd></div>
          ))}
        </dl>
      )}
      {issue.reference && <p className="mt-1 text-slate-600"><a href={issue.reference.url} target="_blank" rel="noreferrer" className="font-semibold text-blue-700 underline">재개발닷컴에서 직접 보기</a> · 이름만 {issue.reference.asOf}에 저장</p>}
      {p && <p className="mt-2"><Link href={`/redevelopment/zone/${p.id.replace(/^project:/, "")}`} target="_blank" className="font-semibold text-blue-700 underline">우리 사이트 화면 보기</Link></p>}

      {!p && (
        <div className="mt-3 space-y-2">
          {choices.length > 0 && <p className="font-semibold">{found ? "검색한 사업" : "같은 사업일 수 있는 곳"}</p>}
          {choices.map((o) => (
            <div key={o.id} className="flex items-center gap-3 rounded-xl bg-slate-50 px-3 py-2">
              <div className="min-w-0 flex-1"><p className="font-bold">{o.name}</p><p className="break-words text-xs text-slate-600">{[o.type, o.stage || "단계 없음", o.address].filter(Boolean).join(" · ")}</p></div>
              <button type="button" disabled={busy} className={`${plain} shrink-0`} onClick={() => void run({ action: "link", target: o.id })}>같은 곳</button>
            </div>
          ))}
          {found && !found.length && <p className="text-slate-600">찾은 사업이 없습니다.</p>}
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void search(); }}>
            <input aria-label="우리 자료에서 사업 찾기" className={field} value={find} onChange={(e) => setFind(e.target.value)} placeholder="우리 자료에서 이름·지번 찾기" />
            <button className={`${plain} shrink-0`} disabled={!find.trim()}>찾기</button>
          </form>
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        {issue.suggest && <button type="button" disabled={busy} className={strong} onClick={() => void run({ action: "fix", stage: issue.suggest, basis: [from?.label, from?.stage, from?.date].filter(Boolean).join(" ") })}>&lsquo;{issue.suggest}&rsquo;로 고치기</button>}
        <button type="button" disabled={busy} aria-expanded={open} className={plain} onClick={() => setOpen(!open)}>{p ? "직접 고치기" : "새로 추가"}</button>
        {(issue.kind === "behind" || issue.kind === "ahead") && <button type="button" disabled={busy} className={plain} onClick={() => void run({ action: "ok" })}>우리 값이 맞음</button>}
        {!p && <button type="button" disabled={busy} className={plain} onClick={() => void run({ action: "none" })}>사업 아님</button>}
        <button type="button" disabled={busy} className={plain} onClick={() => void run({ action: "hold" })}>나중에</button>
      </div>

      {open && (
        <form className="mt-3 grid grid-cols-1 gap-2 border-t border-slate-100 pt-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); void run({ action: p ? "fix" : "add", name, type, stage, address, basis }); }}>
          <label className="font-semibold">이름<input className={`${field} mt-1`} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} /></label>
          <label className="font-semibold">단계<select className={`${field} mt-1`} value={stage} onChange={(e) => setStage(e.target.value)} required={!p}>
            <option value="">{p ? "그대로" : "고르기"}</option>{STAGES.map((s) => <option key={s}>{s}</option>)}
          </select></label>
          <label className="font-semibold">사업 종류<select className={`${field} mt-1`} value={type} onChange={(e) => setType(e.target.value)}>
            {p && <option value="">그대로</option>}{renewalTypes.map((t) => <option key={t}>{t}</option>)}
          </select></label>
          <label className="font-semibold">동·지번<input className={`${field} mt-1`} value={address} maxLength={120} onChange={(e) => setAddress(e.target.value)} placeholder="예: 번동 411" required={!p || issue.kind === "nolocation"} /></label>
          <label className="font-semibold sm:col-span-2">근거<input className={`${field} mt-1`} value={basis} maxLength={300} onChange={(e) => setBasis(e.target.value)} placeholder="고시 번호나 구청·정비몽땅 주소" required /></label>
          <button className={`${strong} sm:col-span-2`} disabled={busy}>{busy ? "저장 중" : p ? "고친 내용 저장" : "사업 추가"}</button>
        </form>
      )}
      {error && <p role="alert" className="mt-2 font-semibold text-rose-700">{error}</p>}
    </article>
  );
}
