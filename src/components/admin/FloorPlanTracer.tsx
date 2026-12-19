"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { calibrateScale, renderPlanSvg, ROOM_KINDS, roomAreaSqm, type PlanLayout, type PlanRoom, type RoomKind } from "@/lib/floorPlanLayout";

/**
 * 평면도 다시 그리기.
 * 건설사 도면을 이 브라우저에서만 열어 밑그림으로 깔고(서버에 올리지 않음), 방마다 사각형을 그려 위치·크기만 옮긴다.
 * 저장하면 그 배치를 찾아줘 그림 규칙으로 새로 그린 webp와 방 배치 기록만 저장된다.
 */
const SNAP = 10; // 원본 픽셀 기준: 다른 방 모서리와 이만큼 가까우면 붙인다

type Drag =
  | { mode: "draw"; x0: number; y0: number; x: number; y: number }
  | { mode: "move"; index: number; dx: number; dy: number }
  | { mode: "resize"; index: number };

function snapValue(v: number, targets: number[]) {
  let best = v, dist = SNAP;
  for (const t of targets) if (Math.abs(t - v) < dist) { best = t; dist = Math.abs(t - v); }
  return Math.round(best);
}

export default function FloorPlanTracer({ aptId, aptLabel, onSaved }: { aptId: string; aptLabel: string; onSaved: () => void }) {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [natural, setNatural] = useState({ w: 0, h: 0 });
  const [rooms, setRooms] = useState<PlanRoom[]>([]);
  const [kind, setKind] = useState<RoomKind>("bed");
  const [selected, setSelected] = useState<number | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [opacity, setOpacity] = useState(0.6);
  const [type, setType] = useState("");
  const [area, setArea] = useState("");
  const [source, setSource] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => () => { if (imageUrl) URL.revokeObjectURL(imageUrl); }, [imageUrl]);

  const metersPerUnit = useMemo(() => calibrateScale(rooms, Number(area)), [rooms, area]);
  const layout: PlanLayout = useMemo(() => ({ version: 1, rooms, metersPerUnit }), [rooms, metersPerUnit]);
  const title = type && Number(area) > 0 ? `${type.toUpperCase()} · 전용 ${Number(area)}㎡` : undefined;
  const previewSvg = useMemo(() => rooms.length ? renderPlanSvg(layout, { title, width: 640 }) : "", [layout, rooms.length, title]);

  // 화면 좌표 → 원본 도면 픽셀
  const toImage = (clientX: number, clientY: number) => {
    const rect = boxRef.current!.getBoundingClientRect();
    const s = natural.w / rect.width;
    return { x: Math.max(0, Math.min(natural.w, (clientX - rect.left) * s)), y: Math.max(0, Math.min(natural.h, (clientY - rect.top) * s)) };
  };
  const edgesX = (skip?: number) => rooms.flatMap((r, i) => (i === skip ? [] : [r.x, r.x + r.w]));
  const edgesY = (skip?: number) => rooms.flatMap((r, i) => (i === skip ? [] : [r.y, r.y + r.h]));

  const onPointerDown = (e: React.PointerEvent) => {
    if (!imageUrl) return;
    const p = toImage(e.clientX, e.clientY);
    const target = (e.target as HTMLElement).dataset;
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* 포인터를 잡지 못해도 그리기는 된다 */ }
    if (target.handle) { const i = Number(target.handle); setSelected(i); setDrag({ mode: "resize", index: i }); return; }
    if (target.room) { const i = Number(target.room); setSelected(i); setDrag({ mode: "move", index: i, dx: p.x - rooms[i].x, dy: p.y - rooms[i].y }); return; }
    setSelected(null);
    setDrag({ mode: "draw", x0: p.x, y0: p.y, x: p.x, y: p.y });
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag) return;
    const p = toImage(e.clientX, e.clientY);
    if (drag.mode === "draw") setDrag({ ...drag, x: p.x, y: p.y });
    else if (drag.mode === "move") {
      setRooms((list) => list.map((r, i) => i !== drag.index ? r : {
        ...r,
        x: snapValue(p.x - drag.dx, edgesX(i).concat(edgesX(i).map((v) => v - r.w))),
        y: snapValue(p.y - drag.dy, edgesY(i).concat(edgesY(i).map((v) => v - r.h))),
      }));
    } else {
      setRooms((list) => list.map((r, i) => i !== drag.index ? r : {
        ...r,
        w: Math.max(8, snapValue(p.x, edgesX(i)) - r.x),
        h: Math.max(8, snapValue(p.y, edgesY(i)) - r.y),
      }));
    }
  };
  const onPointerUp = () => {
    if (drag?.mode === "draw") {
      const x0 = snapValue(Math.min(drag.x0, drag.x), edgesX()), y0 = snapValue(Math.min(drag.y0, drag.y), edgesY());
      const x1 = snapValue(Math.max(drag.x0, drag.x), edgesX()), y1 = snapValue(Math.max(drag.y0, drag.y), edgesY());
      if (x1 - x0 > 8 && y1 - y0 > 8) {
        const count = rooms.filter((r) => r.kind === kind).length;
        const label = kind === "bed" ? (count === 0 ? "안방" : `침실${count + 1}`) : ROOM_KINDS[kind].label;
        setRooms((list) => [...list, { kind, label, x: x0, y: y0, w: x1 - x0, h: y1 - y0 }]);
      }
    }
    setDrag(null);
  };

  // 선택한 방을 화살표로 1px(Shift 10px)씩 옮긴다
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (selected === null || (e.target as HTMLElement).closest("input,select,textarea")) return;
      const step = e.shiftKey ? 10 : 1;
      const move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
      if (move) { e.preventDefault(); setRooms((list) => list.map((r, i) => i === selected ? { ...r, x: Math.max(0, r.x + move[0]), y: Math.max(0, r.y + move[1]) } : r)); }
      if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); setRooms((list) => list.filter((_, i) => i !== selected)); setSelected(null); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected]);

  const pickImage = (file?: File) => {
    if (!file) return;
    if (imageUrl) URL.revokeObjectURL(imageUrl);
    setImageUrl(URL.createObjectURL(file));
    setRooms([]);
    setSelected(null);
  };

  async function save() {
    setNotice("");
    if (!rooms.length || !type.trim() || !(Number(area) > 0) || !source.trim()) { setNotice("주택형, 전용면적, 참고한 자료, 방 배치를 모두 채워 주세요."); return; }
    setBusy(true);
    try {
      // 브라우저에서 그림을 webp로 만든다 (서버에는 한글 글꼴이 없어 글씨가 깨진다)
      const svg = renderPlanSvg(layout, { title, width: 1400 });
      const img = new Image();
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
      canvas.getContext("2d")!.drawImage(img, 0, 0);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.82));
      if (!blob) throw new Error("webp");
      const data = new FormData();
      data.set("file", new File([blob], "plan.webp", { type: "image/webp" }));
      data.set("type", type.trim());
      data.set("area", String(Number(area)));
      data.set("source", `찾아줘가 다시 그림 · 참고: ${source.trim()}`.slice(0, 500));
      data.set("redrawn", "1");
      data.set("layout", JSON.stringify(layout));
      const res = await fetch(`/api/floor-plans?aptId=${encodeURIComponent(aptId)}`, { method: "POST", body: data });
      if (!res.ok) { setNotice(res.status === 401 ? "관리자 로그인이 필요합니다." : "저장하지 못했습니다. 입력값을 확인해 주세요."); return; }
      setNotice(`저장했습니다 (${Math.round(blob.size / 1024)}KB). 상세 페이지에 바로 나옵니다.`);
      onSaved();
    } catch {
      setNotice("그림을 만들지 못했습니다. 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  }

  // 원본 픽셀을 밑그림 크기 대비 %로 놓는다 (화면 크기가 바뀌어도 맞음)
  const box = (r: { x: number; y: number; w: number; h: number }) => natural.w && natural.h
    ? { left: `${(r.x / natural.w) * 100}%`, top: `${(r.y / natural.h) * 100}%`, width: `${(r.w / natural.w) * 100}%`, height: `${(r.h / natural.h) * 100}%` }
    : { display: "none" };
  const preview = drag?.mode === "draw" ? { x: Math.min(drag.x0, drag.x), y: Math.min(drag.y0, drag.y), w: Math.abs(drag.x - drag.x0), h: Math.abs(drag.y - drag.y0) } : null;
  const totalArea = rooms.filter((r) => r.kind !== "balcony").reduce((s, r) => s + (roomAreaSqm(r, metersPerUnit) || 0), 0);

  return (
    <section className="space-y-4 rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4">
      <div>
        <h3 className="font-black text-slate-900">✏️ 평면도 다시 그리기 · {aptLabel}</h3>
        <p className="mt-1 text-xs leading-5 text-slate-600">
          건설사 평면도(분양 홈페이지·카탈로그·모집공고)를 밑그림으로 열고, 방마다 사각형을 그려 위치와 크기만 옮기세요.
          밑그림은 이 화면에서만 보이고 서버에 올라가지 않습니다. 저장되는 것은 찾아줘 스타일로 새로 그린 그림과 방 배치뿐입니다.
        </p>
      </div>

      <div className="grid gap-2 sm:grid-cols-3">
        <input value={type} onChange={(e) => setType(e.target.value)} maxLength={24} placeholder="주택형 (예: 84A)" className="rounded-lg border bg-white p-2 text-sm" />
        <input value={area} onChange={(e) => setArea(e.target.value)} type="number" min="1" max="2000" step="0.01" placeholder="전용면적 ㎡ (예: 84.97)" className="rounded-lg border bg-white p-2 text-sm" />
        <input value={source} onChange={(e) => setSource(e.target.value)} maxLength={200} placeholder="참고한 자료 (예: OO자이 분양 홈페이지)" className="rounded-lg border bg-white p-2 text-sm" />
      </div>

      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className="cursor-pointer rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white">
          밑그림 도면 열기
          <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => pickImage(e.target.files?.[0])} />
        </label>
        <label className="flex items-center gap-2 text-xs text-slate-600">밑그림 진하기
          <input type="range" min="0.1" max="1" step="0.05" value={opacity} onChange={(e) => setOpacity(Number(e.target.value))} />
        </label>
        {rooms.length > 0 && <button type="button" onClick={() => { if (confirm("그린 방을 모두 지울까요?")) { setRooms([]); setSelected(null); } }} className="text-xs font-bold text-rose-600">모두 지우기</button>}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-xs font-bold text-slate-500">그릴 방 종류</span>
        {(Object.keys(ROOM_KINDS) as RoomKind[]).map((k) => (
          <button key={k} type="button" onClick={() => setKind(k)}
            className={`rounded-full border px-3 py-1 text-xs font-bold ${kind === k ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-200 bg-white text-slate-700"}`}>
            <span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm align-middle" style={{ background: ROOM_KINDS[k].floor }} />{ROOM_KINDS[k].label}
          </button>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div>
          {!imageUrl ? (
            <div className="flex h-72 items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-white text-sm text-slate-400">밑그림 도면을 열어 주세요</div>
          ) : (
            <div
              ref={boxRef}
              className="relative touch-none select-none overflow-hidden rounded-xl border bg-white"
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={imageUrl} alt="" draggable={false} style={{ opacity }} className="pointer-events-none block w-full" onLoad={(e) => setNatural({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })} />
              {rooms.map((r, i) => (
                <div key={i} data-room={i}
                  className={`absolute cursor-move border-2 ${selected === i ? "border-indigo-600" : "border-slate-700/70"}`}
                  style={{ ...box(r), background: `${ROOM_KINDS[r.kind].floor}b3` }}>
                  <span data-room={i} className="pointer-events-none absolute left-1 top-0.5 text-[10px] font-bold text-slate-800">{r.label}</span>
                  <span data-handle={i} className="absolute -bottom-1.5 -right-1.5 h-3 w-3 cursor-se-resize rounded-sm bg-indigo-600" />
                </div>
              ))}
              {preview && <div className="pointer-events-none absolute border-2 border-dashed border-indigo-600 bg-indigo-200/40" style={box(preview)} />}
            </div>
          )}
          <p className="mt-2 text-[11px] leading-4 text-slate-500">빈 곳을 끌어 방 추가 · 방을 끌어 이동 · 오른쪽 아래 점으로 크기 조절 · 화살표 1px(Shift 10px) · Delete 삭제. 모서리는 옆 방에 자동으로 붙습니다.</p>
        </div>

        <div className="space-y-3">
          <div className="overflow-hidden rounded-xl border bg-white">
            {previewSvg ? <div className="[&>svg]:h-auto [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: previewSvg }} /> : <div className="flex h-72 items-center justify-center text-sm text-slate-400">방을 그리면 미리보기가 나옵니다</div>}
          </div>
          {selected !== null && rooms[selected] && (
            <div className="flex items-center gap-2 rounded-xl bg-white p-2 text-sm">
              <span className="text-xs font-bold text-slate-500">선택한 방</span>
              <select value={rooms[selected].kind} onChange={(e) => { const k = e.target.value as RoomKind; setRooms((list) => list.map((r, i) => i === selected ? { ...r, kind: k, label: ROOM_KINDS[k].label } : r)); }} className="rounded-lg border p-1.5 text-xs">
                {(Object.keys(ROOM_KINDS) as RoomKind[]).map((k) => <option key={k} value={k}>{ROOM_KINDS[k].label}</option>)}
              </select>
              <input value={rooms[selected].label} maxLength={16} onChange={(e) => setRooms((list) => list.map((r, i) => i === selected ? { ...r, label: e.target.value } : r))} className="flex-1 rounded-lg border p-1.5" />
              <button type="button" onClick={() => { setRooms((list) => list.filter((_, i) => i !== selected)); setSelected(null); }} className="text-xs font-bold text-rose-600">삭제</button>
            </div>
          )}
          <p className="text-xs text-slate-500">
            방 {rooms.length}개{metersPerUnit ? ` · 발코니 제외 합계 ${totalArea.toFixed(1)}㎡ (전용면적에 맞춰 크기를 계산합니다)` : " · 전용면적을 넣으면 방마다 넓이가 표시됩니다"}
          </p>
          <button type="button" onClick={save} disabled={busy} className="w-full rounded-xl bg-indigo-600 p-3 text-sm font-black text-white disabled:opacity-50">
            {busy ? "저장 중…" : "다시 그린 평면도 저장 (webp)"}
          </button>
          {notice && <p role="status" className="text-sm font-semibold text-slate-700">{notice}</p>}
        </div>
      </div>
    </section>
  );
}
