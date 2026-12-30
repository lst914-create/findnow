"use client";

import { useEffect, useState } from "react";
import { SIDO_LIST, SIGUNGU_MAP } from "@/lib/regionData";

/** "서울 강남구" 같은 노출 지역을 시·도 / 시·군·구 두 칸으로 고른다. 시·군·구를 비우면 시·도 전체. */
export function RegionSelect({ value, onChange, label = "노출 지역" }: { value: string; onChange: (region: string) => void; label?: string }) {
  const [sido, ...rest] = value.split(" ");
  // 단지 자료에는 "고양시 덕양구", 목록에는 "고양덕양구"로 적혀 있다
  const sigungu = rest.join(" ").replace(/시 (?=\S+구$)/, "");
  const sidoOk = SIDO_LIST.some((s) => s.code === sido && s.code !== "전체");
  const current = sidoOk ? sido : "";
  const districts = current ? SIGUNGU_MAP[current] || [] : [];
  const field = "w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm disabled:bg-slate-50 disabled:text-slate-400";
  return (
    <div>
      <p className="mb-1.5 text-xs font-bold text-slate-500">📍 {label} (시·도 / 시·군·구)</p>
      <div className="grid grid-cols-2 gap-2">
        <select required aria-label={`${label} 시·도`} value={current} onChange={(e) => onChange(e.target.value)} className={field}>
          <option value="">시·도 선택</option>
          {SIDO_LIST.filter((s) => s.code !== "전체").map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
        </select>
        <select aria-label={`${label} 시·군·구`} value={districts.includes(sigungu) ? sigungu : ""} disabled={!current} onChange={(e) => onChange(e.target.value ? `${current} ${e.target.value}` : current)} className={field}>
          <option value="">{current ? `${current} 전체` : "시·군·구"}</option>
          {districts.map((d) => <option key={d} value={d}>{d}</option>)}
        </select>
      </div>
    </div>
  );
}

type Apt = { id: string; name: string; region: string; district: string };

/** 단지 이름으로 검색해 매물·배너 대상 아파트를 고른다 (노출 지역이 정해져 있으면 그 안에서). */
export function ApartmentPicker({ region, value, onPick, placeholder = "단지 이름 검색 (예: 래미안, 유보라)", label = "대상 아파트 단지", hint = "고른 단지의 상세 페이지에 매물이 노출됩니다." }: {
  region: string; value: Apt | null; onPick: (apt: Apt | null) => void; placeholder?: string; label?: string; hint?: string;
}) {
  const [q, setQ] = useState("");
  const [items, setItems] = useState<Apt[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) return;
    const abort = new AbortController();
    const timer = setTimeout(() => {
      setLoading(true);
      fetch(`/api/apartment/search?q=${encodeURIComponent(term)}&region=${encodeURIComponent(region)}`, { signal: abort.signal })
        .then((r) => r.json())
        .then((d) => setItems(d.items || []))
        .catch(() => undefined)
        .finally(() => setLoading(false));
    }, 250);
    return () => { clearTimeout(timer); abort.abort(); };
  }, [q, region]);

  if (value) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3">
        <span className="text-lg">🏢</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-black text-slate-900">{value.name}</span>
          <span className="block truncate text-xs text-slate-500">{value.region} {value.district}</span>
        </span>
        <button type="button" onClick={() => { onPick(null); setQ(""); setItems([]); }} className="shrink-0 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 transition active:scale-95">변경</button>
      </div>
    );
  }
  const term = q.trim();
  return (
    <div>
      <p className="mb-1.5 text-xs font-bold text-slate-500">🏢 {label}{region ? ` (${region} 안에서 검색)` : ""}</p>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} aria-label={`${label} 검색`} className="w-full rounded-xl border border-slate-200 px-4 py-3" />
      {term.length >= 2 && (
        <ul className="mt-2 max-h-72 divide-y divide-slate-100 overflow-auto rounded-xl border border-slate-200 bg-white">
          {loading && !items.length && <li className="px-4 py-3 text-sm text-slate-400">찾는 중…</li>}
          {!loading && !items.length && <li className="px-4 py-3 text-sm text-slate-500">{region ? `${region}에서 ` : ""}&lsquo;{term}&rsquo; 단지를 찾지 못했습니다.{region ? " 지역을 넓혀 보세요." : ""}</li>}
          {items.map((a) => (
            <li key={a.id}>
              <button type="button" onClick={() => onPick(a)} className="block w-full px-4 py-2.5 text-left transition hover:bg-slate-50 active:scale-[0.99]">
                <span className="block break-keep text-sm font-bold text-slate-900">{a.name}</span>
                <span className="mt-0.5 block text-xs text-slate-500">{a.region} {a.district}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {term.length < 2 && <p className="mt-1 text-xs text-slate-400">단지 이름을 두 글자 이상 입력하면 목록이 나옵니다. {hint}</p>}
    </div>
  );
}

const PHOTO_LIMIT = 10;
const MAX_EDGE = 1600;
const kb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1024))}KB`);

/** 브라우저에서 긴 변 1600px로 줄이고 webp로 바꾼다. 못 읽는 형식(예: 일부 브라우저의 HEIC)은 null. */
async function toWebp(file: File): Promise<Blob | null> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.8));
    // webp 인코딩을 못 하는 브라우저는 png를 돌려준다 → jpeg로 보내고 서버가 webp로 바꾼다
    if (blob && blob.type === "image/webp") return blob;
    return await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
  } catch {
    return null;
  }
}

/** 매물 사진 최대 10장. 브라우저에서 webp로 줄여 한 장씩 올리고, 첫 장이 대표 사진이 된다. */
export function PhotoUploader({ partnerId, secret, photos, onChange }: {
  partnerId: string; secret: string; photos: string[]; onChange: (photos: string[]) => void;
}) {
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState("");
  const left = PHOTO_LIMIT - photos.length;

  async function add(files: FileList | null) {
    if (!files?.length) return;
    const picked = Array.from(files).filter((f) => f.type.startsWith("image/") || /\.(heic|heif)$/i.test(f.name)).slice(0, left);
    if (!picked.length) { setNote(left ? "사진 파일만 올릴 수 있습니다." : `사진은 ${PHOTO_LIMIT}장까지 올릴 수 있습니다.`); return; }
    let next = [...photos]; let before = 0; let after = 0; const failed: string[] = [];
    for (const [i, file] of picked.entries()) {
      setBusy(`${i + 1}/${picked.length}장 변환·업로드 중…`);
      const blob = await toWebp(file);
      if (!blob) { failed.push(file.name); continue; }
      const response = await fetch("/api/partner-photos", { method: "POST", headers: { "x-partner-id": partnerId, "x-partner-secret": secret, "Content-Type": blob.type }, body: blob }).catch(() => null);
      const data = response ? await response.json().catch(() => ({})) : {};
      if (!response?.ok || !data.photo) { failed.push(file.name); continue; }
      next = [...next, data.photo as string]; before += file.size; after += Number(data.bytes) || blob.size;
      onChange(next);
    }
    setBusy("");
    const saved = before ? `원본 ${kb(before)} → ${kb(after)}로 줄여 저장했습니다.` : "";
    setNote([saved, failed.length ? `${failed.length}장은 읽지 못했습니다(HEIC는 JPG로 바꿔 올려 주세요).` : "", Array.from(files).length > picked.length ? `${PHOTO_LIMIT}장을 넘는 사진은 빠졌습니다.` : ""].filter(Boolean).join(" "));
  }

  const move = (index: number, to: number) => {
    if (to < 0 || to >= photos.length) return;
    const next = [...photos]; const [item] = next.splice(index, 1); next.splice(to, 0, item); onChange(next);
  };

  return (
    <div>
      <p className="mb-1.5 text-xs font-bold text-slate-500">📷 사진 ({photos.length}/{PHOTO_LIMIT}) · 첫 장이 대표 사진</p>
      <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
        {photos.map((ref, i) => (
          <div key={ref} className="group relative aspect-square overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/api/partner-photos?p=${encodeURIComponent(ref)}`} alt={`매물 사진 ${i + 1}`} className="h-full w-full object-cover" />
            {i === 0 && <span className="absolute left-1 top-1 rounded-md bg-blue-600 px-1.5 py-0.5 text-[10px] font-black text-white">대표</span>}
            <button type="button" aria-label="사진 빼기" onClick={() => onChange(photos.filter((p) => p !== ref))} className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-black/60 text-xs font-black text-white transition active:scale-90">✕</button>
            <div className="absolute inset-x-1 bottom-1 flex justify-between">
              <button type="button" aria-label="앞으로" disabled={i === 0} onClick={() => move(i, i - 1)} className="grid h-6 w-6 place-items-center rounded-full bg-white/90 text-xs font-black text-slate-700 shadow transition active:scale-90 disabled:opacity-0">‹</button>
              <button type="button" aria-label="뒤로" disabled={i === photos.length - 1} onClick={() => move(i, i + 1)} className="grid h-6 w-6 place-items-center rounded-full bg-white/90 text-xs font-black text-slate-700 shadow transition active:scale-90 disabled:opacity-0">›</button>
            </div>
          </div>
        ))}
        {left > 0 && (
          <label className={`grid aspect-square cursor-pointer place-items-center rounded-xl border-2 border-dashed border-slate-300 bg-white text-center text-xs font-bold text-slate-500 transition hover:border-blue-400 hover:text-blue-600 active:scale-95 ${busy ? "pointer-events-none opacity-60" : ""}`}>
            <span><span className="block text-2xl">＋</span>사진 추가</span>
            <input type="file" accept="image/*,.heic,.heif" multiple className="sr-only" disabled={Boolean(busy)} onChange={(e) => { void add(e.target.files); e.target.value = ""; }} />
          </label>
        )}
      </div>
      <p className="mt-1.5 text-xs text-slate-400">{busy || note || "JPG·PNG·WEBP를 올리면 자동으로 webp로 줄여 저장합니다. 사진의 위치 정보는 지워집니다."}</p>
    </div>
  );
}
