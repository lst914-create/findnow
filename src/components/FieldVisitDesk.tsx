"use client";

import { useCallback, useEffect, useState } from "react";
import FieldVisitReport from "@/components/FieldVisitReport";
import { PhotoUploader } from "@/components/PartnerFormPickers";
import { REPORT_SECTIONS, VISIT_STATUS, visitTier, type DeskVisit, type ReportSectionKey } from "@/lib/fieldVisitTypes";

type Credentials = { id: string; secret: string };
const field = "w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm";
const todayKst = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);

/** 활동 지역("서울 강남구, 서초구")의 시·도와 시·군·구가 요청 지역과 맞는지 */
function inMyArea(area: string, region: string) {
  const [sido, sigungu] = region.split(" ");
  if (!area.includes(sido)) return false;
  const districts = area.replace(sido, "").match(/[가-힣]+(구|시|군)/g);
  return !sigungu || !districts?.length || districts.some((d) => sigungu.includes(d) || d.includes(sigungu));
}

/** 파트너 센터(공인중개사): 임장 요청을 맡고 사진 보고서를 보낸다. */
export default function FieldVisitDesk({ credentials, live }: { credentials: Credentials; live: boolean }) {
  const [visits, setVisits] = useState<DeskVisit[] | null>(null);
  const [area, setArea] = useState("");
  const [everywhere, setEverywhere] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [writing, setWriting] = useState("");

  const load = useCallback(async () => {
    const response = await fetch(`/api/field-visits/manage?partnerId=${credentials.id}`, { cache: "no-store", headers: { "x-partner-secret": credentials.secret } }).catch(() => null);
    const data = (await response?.json().catch(() => null)) as { visits?: DeskVisit[]; region?: string; error?: string } | null;
    if (!response?.ok || !data?.visits) { setError(data?.error || "임장 요청을 불러오지 못했습니다."); return; }
    setVisits(data.visits); setArea(data.region || "");
  }, [credentials]);
  useEffect(() => { const first = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(first); }, [load]);

  async function send(visitId: string, body: Record<string, unknown>) {
    setBusy(visitId); setError("");
    const response = await fetch("/api/field-visits/manage", { method: "PATCH", headers: { "Content-Type": "application/json", "x-partner-secret": credentials.secret }, body: JSON.stringify({ partnerId: credentials.id, visitId, ...body }) }).catch(() => null);
    const data = (await response?.json().catch(() => null)) as { error?: string } | null;
    setBusy("");
    await load();
    if (!response?.ok) { setError(data?.error || "처리하지 못했습니다. 잠시 후 다시 시도해 주세요."); return false; }
    return true;
  }

  const mine = visits?.filter((v) => v.mine) || [];
  const waiting = visits?.filter((v) => v.status === "open") || [];
  const shown = everywhere ? waiting : waiting.filter((v) => inMyArea(area, v.region));

  const summary = (v: DeskVisit) => (
    <>
      <p className="text-xs font-bold text-blue-600">[{visitTier(v).label}] {v.kind} · {v.region}{v.wish_date ? ` · 희망일 ${v.wish_date}` : ""}{v.mine ? ` · ${VISIT_STATUS[v.status]}` : ""}</p>
      <h4 className="mt-1 font-extrabold text-slate-900">{v.target}</h4>
      <p className="mt-1 text-xs text-slate-500">{v.name} · {v.purpose}{v.checks.length ? ` · 확인할 것: ${v.checks.join(", ")}` : ""}</p>
      <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">{v.detail}</p>
      {v.status !== "canceled" && <p className="mt-2 break-keep text-xs text-slate-500">해야 할 일: {VISIT_TODO(v)}</p>}
    </>
  );

  return (
    <div className="space-y-6">
      {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
      {!visits && !error && <p className="text-sm text-slate-500">불러오는 중…</p>}

      {mine.length > 0 && (
        <section className="space-y-3">
          <h3 className="font-black">내가 맡은 임장</h3>
          {mine.map((v) => (
            <article key={v.id} className="space-y-3 rounded-2xl border border-blue-200 p-4">
              <div>{summary(v)}</div>
              {v.contact && v.status !== "canceled" && <a href={`tel:${v.contact.replace(/[^0-9+]/g, "")}`} className="inline-block rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white">📞 {v.contact}</a>}
              {v.report && writing !== v.id && <FieldVisitReport report={v.report} partnerName={v.partner_name} />}
              {writing === v.id && <ReportForm visit={v} credentials={credentials} busy={busy === v.id} onCancel={() => setWriting("")} onSend={async (body) => { if (await send(v.id, { action: "report", ...body })) { setWriting(""); return true; } return false; }} />}
              {live && writing !== v.id && (v.status === "accepted" || v.status === "reported") && (
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => setWriting(v.id)} className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white">{v.report ? "보고서 고치기" : "보고서 쓰기"}</button>
                  {v.status === "accepted" && <button type="button" disabled={busy === v.id} onClick={() => { if (window.confirm("이 임장을 다른 중개사에게 넘길까요?")) void send(v.id, { action: "release" }); }} className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold text-slate-600">못 가게 됐어요</button>}
                </div>
              )}
            </article>
          ))}
        </section>
      )}

      {visits && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-black">기다리는 요청 {shown.length}</h3>
            <label className="flex items-center gap-1.5 text-xs font-bold text-slate-600"><input type="checkbox" checked={everywhere} onChange={(e) => setEverywhere(e.target.checked)} /> 전국 모두 보기</label>
          </div>
          {!shown.length && <p className="rounded-xl bg-slate-50 p-5 text-center text-sm text-slate-500">{everywhere ? "지금 기다리는 요청이 없습니다." : `활동 지역(${area})에 기다리는 요청이 없습니다.`}</p>}
          {shown.map((v) => (
            <article key={v.id} className="rounded-2xl border border-slate-200 p-4">
              {summary(v)}
              {live && <button type="button" disabled={Boolean(busy)} onClick={() => void send(v.id, { action: "accept" })} className="mt-3 rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{busy === v.id ? "확인 중…" : "이 임장 맡기"}</button>}
            </article>
          ))}
          <p className="text-xs text-slate-500">요청을 맡으면 요청자의 이름과 연락처가 나옵니다.</p>
        </section>
      )}
    </div>
  );
}

const VISIT_TODO = (v: DeskVisit) => {
  const { minPhotos, required } = visitTier(v);
  return `사진 ${minPhotos}장 이상, ${REPORT_SECTIONS.filter((s) => required.includes(s.key)).map((s) => s.label).join(", ")}`;
};

type Draft = { visitedOn: string; photos: string[]; sections: Partial<Record<ReportSectionKey, string>> };

function ReportForm({ visit, credentials, busy, onSend, onCancel }: { visit: DeskVisit; credentials: Credentials; busy: boolean; onSend: (draft: Draft) => Promise<boolean>; onCancel: () => void }) {
  const draftKey = `findnow_visit_draft_${visit.id}`;
  // 현장에서 쓰다가 화면이 닫혀도 이어 쓸 수 있게 이 기기에 임시 저장한다
  const [draft, setDraft] = useState<Draft>(() => {
    try { const saved = localStorage.getItem(draftKey); if (saved) return JSON.parse(saved) as Draft; } catch { /* 손상된 값은 무시 */ }
    return { visitedOn: visit.report?.visited_on || todayKst(), photos: visit.report?.photos || [], sections: visit.report?.sections || {} };
  });
  useEffect(() => { try { localStorage.setItem(draftKey, JSON.stringify(draft)); } catch { /* 저장이 막힌 브라우저 */ } }, [draft, draftKey]);

  const { minPhotos, required, label } = visitTier(visit);
  // 고급에만 있는 항목은 기본 보고서에서 보여 주지 않는다
  const sections = REPORT_SECTIONS.filter((s) => required.includes(s.key) || s.key === "market");

  return (
    <form className="space-y-4 rounded-2xl bg-slate-50 p-4" onSubmit={async (e) => { e.preventDefault(); if (await onSend(draft)) localStorage.removeItem(draftKey); }}>
      <label className="block text-xs font-bold text-slate-600">방문한 날짜<input type="date" required max={todayKst()} value={draft.visitedOn} onChange={(e) => setDraft({ ...draft, visitedOn: e.target.value })} className={`${field} mt-1 bg-white`} /></label>
      <PhotoUploader partnerId={credentials.id} secret={credentials.secret} photos={draft.photos} onChange={(photos) => setDraft((old) => ({ ...old, photos }))} />
      <p className="text-xs text-slate-500">{label} 상품이에요. 직접 찍은 사진을 {minPhotos}장 이상 올려 주세요. 사람 얼굴이나 차량 번호가 크게 나온 사진은 빼 주세요.</p>
      {sections.map((s) => (
        <label key={s.key} className="block text-sm font-bold text-slate-900">{s.label}{!required.includes(s.key) && <span className="font-medium text-slate-400"> (선택)</span>}
          <textarea rows={3} maxLength={3000} required={required.includes(s.key)} placeholder={s.hint} value={draft.sections[s.key] || ""} onChange={(e) => setDraft({ ...draft, sections: { ...draft.sections, [s.key]: e.target.value } })} className={`${field} mt-1 bg-white font-normal leading-6`} />
        </label>
      ))}
      <div className="flex gap-2">
        <button type="submit" disabled={busy || draft.photos.length < minPhotos} className="flex-1 rounded-xl bg-blue-600 py-3 text-sm font-extrabold text-white disabled:opacity-50">{busy ? "보내는 중…" : draft.photos.length < minPhotos ? `사진 ${minPhotos - draft.photos.length}장 더 필요해요` : "요청자에게 보내기"}</button>
        <button type="button" onClick={onCancel} className="rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-600">닫기</button>
      </div>
    </form>
  );
}
