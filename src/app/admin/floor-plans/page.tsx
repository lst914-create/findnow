"use client";
import { AdminHeader } from "@/components/admin/AdminShell";
import { useState } from "react";
import FloorPlans from "@/components/FloorPlans";
import FloorPlanTracer from "@/components/admin/FloorPlanTracer";

type Apt = { id: string; label: string };
export default function ManagePlans() {
  const [items, setItems] = useState<Apt[]>([]);
  const [apt, select] = useState<Apt>();
  const [notice, notify] = useState("");
  const [version, refresh] = useState(0);
  const [busy, lock] = useState(false);
  async function submit(data: FormData) {
    if (busy) return;
    lock(true);
    notify("");
    try {
      const query = data.get("q");
      const res = query ? await fetch("/api/floor-plans?q=" + encodeURIComponent(String(query))) :
        await fetch("/api/floor-plans?aptId=" + encodeURIComponent(apt!.id), { method: "POST", body: data });
      if (!res.ok) return notify(res.status === 401 ? "관리자 로그인이 필요합니다." : "입력값과 파일을 확인해 주세요.");
      if (query) {
        const list = await res.json();
        setItems(list);
        select(undefined);
        if (!list.length) notify("검색 결과가 없습니다.");
      } else {
        refresh(v => v+1);
        notify("저장했습니다.");
      }
    } catch { notify("요청에 실패했습니다."); } finally { lock(false); }
  }
  return <main className="max-w-5xl mx-auto px-4 py-5 sm:px-6 space-y-4 [&_input]:border [&_input]:rounded-lg [&_input]:p-2">
    <AdminHeader title="평면도 관리" />
    <form action={submit} className="flex gap-2">
      <input required name="q" className="min-w-0 flex-1 bg-white" placeholder="단지명 또는 ID" /><button disabled={busy} className="rounded-lg bg-slate-900 px-4 text-sm font-bold text-white">검색</button>
    </form>
    <div className="max-h-48 overflow-auto">{items.map((a,i) =>
      <button key={i} disabled={busy} className="block text-left p-2 text-sm hover:bg-blue-50"
        onClick={() => {select(a); notify("");}}>{a.label} · {a.id}</button>)}</div>
    <p role="status">{busy ? "처리 중…" : notice}</p>
    {apt && <div key={apt.id + version} className="space-y-4">
      <h2 className="font-bold">{apt.label} · {apt.id}</h2>
      <FloorPlans id={apt.id} onRemove={submit} />
      <FloorPlanTracer aptId={apt.id} aptLabel={apt.label} onSaved={() => refresh(v => v+1)} />
      <details className="rounded-xl border p-3">
      <summary className="cursor-pointer text-sm font-bold text-slate-600">게시 허락을 받은 원본 이미지 그대로 올리기</summary>
      <form action={submit} className="mt-3 grid gap-3">
        <input required name="area" type="number" min="0.0001" max="2000" step="0.0001" placeholder="전용면적(㎡)" />
        <input required name="type" maxLength={24} placeholder="주택형 (예시 84A)" />
        <input required name="source" maxLength={500} placeholder="자료 출처 및 사용 승인 근거" />
        <label>JPG, PNG, WebP 4MB 이하<input className="w-full" required type="file" name="file" accept="image/png,image/jpeg,image/webp" /></label>
        <label><input type="checkbox" required name="permission" /> 이 단지의 평면도이며 게시 권한을 확인했습니다.</label>
        <button className="rounded-xl bg-blue-600 p-3 text-white" disabled={busy}>등록 또는 동일 면적·주택형 교체</button>
      </form>
      </details>
    </div>}
  </main>;
}
