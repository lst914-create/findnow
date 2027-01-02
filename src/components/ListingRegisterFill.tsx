"use client";

import { useEffect, useRef, useState } from "react";
import { areaM2, floorsText, otherArea, type ParcelCandidate, type RegisterResult, type UnitResult } from "@/lib/landRegisterTypes";

export type RegisterFill = { area_m2: string; dong: string; floor: string };

async function post<T>(body: Record<string, unknown>, url = "/api/land-register"): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  const json = await res?.json().catch(() => null);
  if (!res?.ok || !json) throw new Error(json?.error || "연결이 끊겼습니다. 잠시 뒤 다시 시도해 주세요.");
  return json;
}

async function registerOfApt(apt: string): Promise<RegisterResult> {
  const { address } = await post<{ address: string | null }>({ apt }, "/api/land-register/complex");
  const found = address ? await post<{ parcels: ParcelCandidate[]; exact: boolean }>({ q: address }) : null;
  if (!found?.exact || found.parcels.length !== 1) throw new Error("이 단지의 대장 주소를 찾지 못했습니다.");
  return (await post<{ register: RegisterResult }>({ pnu: found.parcels[0].pnu })).register;
}

/** 매물 등록: 고른 단지의 대장에서 전용면적·동·층을 채우고, 건물 정보를 설명에 붙인다. 호수는 조회에만 쓰고 저장하지 않는다. */
export default function ListingRegisterFill({ aptId, onFill, onDescribe }: { aptId: string; onFill: (v: RegisterFill) => void; onDescribe: (text: string) => void }) {
  const [reg, setReg] = useState<RegisterResult | null>(null), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const [dong, setDong] = useState(""), [ho, setHo] = useState(""), [unit, setUnit] = useState<UnitResult | null>(null), [described, setDescribed] = useState(false);
  const turn = useRef(0);
  useEffect(() => {
    let alive = true;
    registerOfApt(aptId).then((register) => {
      if (!alive) return;
      setReg(register);
      setDong(register.buildings.find((b) => b.dong)?.dong || register.building?.dong || "");
    }, (e: Error) => alive && setError(e.message));
    return () => { alive = false; };
  }, [aptId]);

  if (error && !reg) return <p className="rounded-xl bg-white p-3 text-xs text-slate-500">{error} 면적과 층은 직접 입력해 주세요.</p>;
  if (!reg) return <p className="rounded-xl bg-white p-3 text-xs text-slate-500">건축물대장을 확인하고 있습니다…</p>;

  const dongs = reg.buildings.map((b) => b.dong).filter((d): d is string => !!d);
  async function fill() {
    if (!reg || !ho.trim() || busy) return;
    const mine = ++turn.current, ask = { pnu: reg.pnu, dong, ho };
    setBusy(true); setError(""); setUnit(null); setDescribed(false);
    try {
      // 건축물대장은 몇 초 걸릴 때가 있어 공시가격 자료로 먼저 채우고, 면적이 다른지는 이어서 확인한다
      const full = post<{ unit: UnitResult }>(ask);
      full.catch(() => undefined);
      let { unit: u } = await post<{ unit: UnitResult }>({ ...ask, quick: true });
      if (u.priceArea) void full.then((r) => mine === turn.current && setUnit(r.unit), () => undefined);
      else u = (await full).unit;
      if (mine !== turn.current) return;
      // 대장 면적에 공유면적이 섞인 옛 아파트는 실거래 신고와 같은 공시 전용면적을 쓴다
      const area = u.priceArea || u.exclusive;
      if (!area) { setError(u.failed.length ? "공공 자료를 잠시 불러오지 못했습니다. 다시 눌러 주세요." : "이 호수를 찾지 못했습니다. 동과 호수를 확인해 주세요."); return; }
      setUnit(u);
      onFill({ area_m2: String(Math.round(area * 100) / 100), dong: dongs.length ? dong.replace(/동$/, "") : "", floor: (u.floor || "").replace(/층$/, "") });
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  function describe() {
    if (!reg) return;
    const b = reg.buildings.find((x) => x.dong === dong) || reg.building;
    const rows = [["총 층수", b && floorsText(b)], ["사용승인일", b?.approvalDate || reg.building?.approvalDate], ["구조", b?.structure], ["주차", reg.building?.parking && `총 ${reg.building.parking.toLocaleString()}대`]].filter((x) => x[1]);
    if (!rows.length) { setError("대장에 적힌 건물 정보가 없습니다."); return; }
    onDescribe(rows.map(([k, v]) => `${k}: ${v}`).join("\n"));
    setDescribed(true);
  }

  const onEnter = (e: React.KeyboardEvent) => { if (e.key === "Enter") { e.preventDefault(); void fill(); } };
  return (
    <div className="space-y-2 rounded-xl border border-blue-200 bg-blue-50/60 p-3">
      <p className="text-xs font-bold text-blue-900">건축물대장에서 불러오기 <span className="font-normal text-slate-500">호수는 조회에만 쓰고 저장하거나 공개하지 않아요</span></p>
      <div className="flex gap-2">
        {dongs.length > 0 && <select aria-label="대장의 동" value={dong} onChange={(e) => setDong(e.target.value)} className="min-w-0 max-w-36 rounded-xl border border-slate-200 bg-white px-2 py-2.5 text-sm">{dongs.map((d) => <option key={d}>{d}</option>)}</select>}
        <input aria-label="대장에서 찾을 호수" inputMode="numeric" maxLength={10} placeholder="호수" value={ho} onChange={(e) => setHo(e.target.value)} onKeyDown={onEnter} className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm" />
        <button type="button" disabled={busy || !ho.trim()} onClick={() => void fill()} className="shrink-0 rounded-xl bg-blue-600 px-3 py-2.5 text-sm font-bold text-white disabled:opacity-50">{busy ? "조회 중" : "자동 입력"}</button>
      </div>
      {error && <p role="alert" className="text-xs text-rose-600">{error}</p>}
      {unit && <p role="status" className="text-xs font-bold text-blue-900">전용면적{dongs.length ? ", 동" : ""}{unit.floor ? ", 층" : ""}을 채웠습니다.</p>}
      {unit && otherArea(unit) && <p className="text-xs leading-relaxed text-amber-900">대장에는 {areaM2(unit.exclusive!)}, 공시가격에는 {areaM2(otherArea(unit)!)}로 적혀 있어 공시가격의 전용면적을 넣었습니다. 대장 원본을 확인해 주세요.</p>}
      <button type="button" disabled={described} onClick={describe} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 disabled:opacity-50">{described ? "설명에 넣었습니다" : "층수·사용승인일·주차를 상세 설명에 넣기"}</button>
    </div>
  );
}
