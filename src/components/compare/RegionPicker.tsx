"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Apartment } from "@/lib/apartments";
import { knownPrice, loadMapRegions, loadRegionApartments, loadRegionPrices } from "@/lib/aptCatalog";
import type { MapRegion } from "@/lib/mapCatalogCodec";
import { SIDO_LIST } from "@/lib/regionData";
import { isRentalOnlyApt } from "@/lib/representativePrice";

const SIDOS = SIDO_LIST.map((s) => s.code).filter((code) => code !== "전체");
const byName = (a: string, b: string) => a.localeCompare(b, "ko");

/** 자료마다 다른 표기("고양시 덕양구"와 "고양덕양구", "세종"과 "세종 세종시")를 하나로 맞춘다 */
function placeOf(region: string): [sido: string, sigungu: string] {
  const [sido, ...rest] = region.split(" ");
  if (sido === "세종") return [sido, "세종시"];
  return [sido, rest.length > 1 ? rest[0].replace(/시$/, "") + rest.slice(1).join("") : rest[0] || sido];
}

/** 동·읍·면 단위로 묶는다. "부발읍아미리"는 부발읍, 리만 적힌 "아미리"도 같은 지역에서 읍·면을 알 수 있으면 그쪽에 넣는다. */
function groupByDong(apts: Apartment[]): Map<string, Apartment[]> {
  const split = (district: string) => /^(.+?[읍면])(.+리)$/.exec(district.replace(/\s/g, ""));
  const parentOf = new Map<string, string>();
  for (const { district } of apts) { const hit = split(district || ""); if (hit) parentOf.set(hit[2], hit[1]); }
  const groups = new Map<string, Apartment[]>();
  for (const apt of apts) {
    const raw = (apt.district || "").replace(/\s/g, "");
    const dong = split(raw)?.[1] || parentOf.get(raw) || raw || "기타";
    const list = groups.get(dong);
    if (list) list.push(apt); else groups.set(dong, [apt]);
  }
  return new Map([...groups].sort((a, b) => byName(a[0], b[0])).map(([dong, list]) => [dong, list.sort((a, b) => byName(a.name, b.name))]));
}

/** 한 지역의 단지. 가격을 비교할 수 없는 곳(임대 전용, 거래가 없는 것으로 확인된 곳)은 뺀다. */
async function loadPlace(regions: MapRegion[]) {
  const [apts] = await Promise.all([
    Promise.all(regions.map(loadRegionApartments)),
    Promise.all(regions.map(loadRegionPrices)).catch(() => undefined),
  ]);
  return groupByDong([...new Map(apts.flat().map((a) => [a.id, a])).values()].filter((a) => !isRentalOnlyApt(a) && knownPrice(a.id) !== null));
}

/** 시·도 → 시·군·구 → 동 → 단지 순서로 비교할 단지를 고르는 창 */
export default function RegionPicker({ base, exclude, onPick, onClose }: { base?: Apartment; exclude: string[]; onPick: (id: string) => void; onClose: () => void }) {
  const [start] = useState(() => (base ? placeOf(base.region) : ["서울", ""]));
  const [sido, setSido] = useState(start[0]);
  const [sigungu, setSigungu] = useState(start[1]);
  const [dong, setDong] = useState("");
  const [picked, setPicked] = useState<Apartment | null>(null);
  const [regions, setRegions] = useState<MapRegion[] | null>(null);
  const [place, setPlace] = useState<{ key: string; dongs: Map<string, Apartment[]> } | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    loadMapRegions().then((list) => { if (alive) setRegions(list); }, () => { if (alive) setError("지역을 불러오지 못했어요."); });
    return () => { alive = false; };
  }, [attempt]);

  const key = sigungu ? `${sido} ${sigungu}` : "";
  useEffect(() => {
    if (!regions || !key) return;
    let alive = true;
    const target = regions.filter((r) => placeOf(r.name).join(" ") === key);
    loadPlace(target).then((dongs) => { if (alive) setPlace({ key, dongs }); }, () => { if (alive) setError("단지를 불러오지 못했어요."); });
    return () => { alive = false; };
  }, [regions, key, attempt]);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKey);
    panel.current?.focus();
    return () => { document.body.style.overflow = overflow; document.removeEventListener("keydown", onKey); before?.focus?.(); };
    // 창이 열려 있는 동안 한 번만 건다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 처음 열었을 때와 지역을 바꿨을 때, 고른 줄이 보이도록 칸을 내린다
  useEffect(() => {
    panel.current?.querySelectorAll<HTMLElement>('[data-column] [aria-pressed="true"]').forEach((el) => {
      const box = el.closest<HTMLElement>("[data-column]")!;
      if (el.offsetTop < box.scrollTop || el.offsetTop + el.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = el.offsetTop - box.clientHeight / 3;
    });
  }, [regions, place]);

  const sigungus = useMemo(() => [...new Set((regions || []).map((r) => placeOf(r.name)).filter(([s]) => s === sido).map(([, g]) => g))].sort(byName), [regions, sido]);
  const dongs = place?.key === key ? place.dongs : null;
  const skip = new Set(exclude);
  const apts = (dongs?.get(dong) || []).filter((a) => !skip.has(a.id));

  const item = (on: boolean) => `block w-full break-keep border-l-4 px-2 py-3 text-left text-sm ${on ? "border-indigo-600 bg-indigo-50 font-extrabold text-indigo-700" : "border-transparent font-semibold text-slate-600 hover:bg-slate-50"}`;
  const column = "relative min-w-0 overflow-y-auto overscroll-contain border-r border-slate-100 last:border-r-0";
  const hint = (text: string) => <p className="break-keep px-3 py-4 text-xs leading-5 text-slate-500">{text}</p>;

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/50 md:items-center" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={panel} role="dialog" aria-modal="true" aria-label="지역 선택" tabIndex={-1} className="flex h-[80dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl bg-white outline-none md:h-[36rem] md:rounded-3xl">
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-5 py-4">
          <h2 className="text-base font-extrabold text-slate-900">지역 선택</h2>
          <button type="button" onClick={onClose} aria-label="닫기" className="-mr-1 p-1 text-2xl leading-none text-slate-400">×</button>
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-[3.25rem_5.5rem_5rem_minmax(0,1fr)] sm:grid-cols-[5rem_8rem_8rem_minmax(0,1fr)]">
          <div data-column aria-label="시·도" role="group" className={column}>
            {SIDOS.map((s) => <button key={s} type="button" aria-pressed={s === sido} onClick={() => { setSido(s); setSigungu(s === "세종" ? "세종시" : ""); setDong(""); setPicked(null); }} className={item(s === sido)}>{s}</button>)}
          </div>
          <div data-column aria-label="시·군·구" role="group" className={column}>
            {!regions && !error && hint("불러오는 중…")}
            {sigungus.map((g) => <button key={g} type="button" aria-pressed={g === sigungu} onClick={() => { setSigungu(g); setDong(""); setPicked(null); }} className={item(g === sigungu)}>{g}</button>)}
          </div>
          <div data-column aria-label="동·읍·면" role="group" className={column}>
            {sigungu && !dongs && !error && hint("불러오는 중…")}
            {dongs && [...dongs.keys()].map((d) => <button key={d} type="button" aria-pressed={d === dong} onClick={() => { setDong(d); setPicked(null); }} className={item(d === dong)}>{d}</button>)}
          </div>
          <div data-column aria-label="단지" role="group" className={column}>
            {!sigungu ? hint("시·군·구를 골라 주세요.") : !dongs ? null : !dong ? hint("동을 고르면 단지가 나와요.") : !apts.length ? hint("비교할 단지가 없어요.") : null}
            {apts.map((a) => (
              <button key={a.id} type="button" aria-pressed={picked?.id === a.id} onClick={() => setPicked(a)} className={item(picked?.id === a.id)}>
                {a.name}{a.household_count > 0 && <span className="ml-1 whitespace-nowrap text-xs font-bold text-indigo-600">{a.household_count.toLocaleString()}세대</span>}
              </button>
            ))}
          </div>
        </div>

        <div className="shrink-0 border-t border-slate-200 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {error
            ? <p role="alert" className="mb-2 text-xs text-rose-700">{error} <button type="button" onClick={() => { setError(""); setAttempt((n) => n + 1); }} className="font-bold underline">다시 시도</button></p>
            : <p className="mb-2 truncate text-xs text-slate-500">{picked ? <>고른 단지: <b className="text-slate-900">{picked.name}</b></> : "거래가 없거나 임대 전용인 단지는 빼고 보여 드려요."}</p>}
          <button type="button" disabled={!picked} onClick={() => { if (picked) onPick(picked.id); }} className="w-full rounded-2xl bg-indigo-600 py-3.5 text-sm font-extrabold text-white disabled:bg-slate-200 disabled:text-slate-500">적용</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
