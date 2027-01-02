"use client";

import Link from "next/link";
import { useMembership } from "@/lib/membershipClient";
import { useEffect, useRef, useState } from "react";
import { areaM2, buildingRows, floorsText, otherArea, registerText, wonText, type ParcelCandidate, type ParcelMap, type RegisterComplex, type RegisterResult, type UnitResult } from "@/lib/landRegisterTypes";

const SAMPLES = ["은마아파트", "서울 강남구 테헤란로 152", "경기 안양시 동안구 호계동 1296"];
const ORIGINALS = [["정부24 (대장 발급)", "https://www.gov.kr"], ["일사편리 (통합 열람)", "https://www.kras.go.kr"], ["토지이음 (이용계획)", "https://www.eum.go.kr"], ["공시가격 알리미", "https://www.realtyprice.kr"], ["인터넷등기소 (등기부)", "https://www.iros.go.kr"]];

async function post<T>(body: Record<string, unknown>, url = "/api/land-register"): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  const json = await res?.json().catch(() => null);
  if (!res?.ok || !json) throw new Error(json?.error || "연결이 끊겼습니다. 잠시 뒤 다시 시도해 주세요.");
  return json;
}

function Rows({ rows }: { rows: [string, string][] }) {
  return <dl className="grid grid-cols-1 gap-x-6 text-sm sm:grid-cols-2">{rows.map(([k, v]) => (
    <div key={k} className="flex gap-3 border-b border-slate-100 py-2"><dt className="w-20 shrink-0 text-slate-500">{k}</dt><dd className="min-w-0 break-keep font-semibold text-slate-900">{v}</dd></div>
  ))}</dl>;
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5"><h3 className="mb-2 font-bold text-slate-900">{title}</h3>{children}</section>;
}

const Empty = ({ text }: { text: string }) => <p className="text-sm text-slate-500">{text}</p>;

function CadastralMap({ pnu }: { pnu: string }) {
  const [map, setMap] = useState<ParcelMap | null | undefined>();
  useEffect(() => {
    let alive = true;
    post<{ map: ParcelMap | null }>({ pnu, map: true }).then((r) => alive && setMap(r.map), () => alive && setMap(null));
    return () => { alive = false; };
  }, [pnu]);
  if (map === undefined) return <div className="h-48 animate-pulse rounded-xl bg-slate-100" />;
  if (!map) return <Empty text="지적도를 불러오지 못했습니다." />;
  const font = Math.max(map.width, map.height) / 32;
  const center = (ring: [number, number][]) => { const x = ring.map((p) => p[0]), y = ring.map((p) => p[1]); return [(Math.min(...x) + Math.max(...x)) / 2, (Math.min(...y) + Math.max(...y)) / 2, Math.max(...x) - Math.min(...x)]; };
  return (
    <svg viewBox={`0 0 ${map.width} ${map.height}`} role="img" aria-label="지적도: 파란 땅이 조회한 필지" className="max-h-80 w-full rounded-xl bg-slate-50">
      {map.parcels.map((p, i) => {
        const [x, y, w] = center(p.rings[0]);
        return <g key={i}>
          <path d={p.rings.map((r) => `M${r.map((q) => q.join(" ")).join("L")}Z`).join("")} fillRule="evenodd" vectorEffect="non-scaling-stroke" className={p.own ? "fill-blue-200 stroke-blue-700" : "fill-white stroke-slate-300"} strokeWidth={p.own ? 2 : 1} />
          {(p.own || w > font * 3) && <text x={x} y={y} fontSize={p.own ? font * 1.2 : font} textAnchor="middle" dominantBaseline="middle" className={p.own ? "fill-blue-900 font-bold" : "fill-slate-400"}>{p.jibun}</text>}
        </g>;
      })}
    </svg>
  );
}

function UnitLookup({ r, unit, onUnit }: { r: RegisterResult; unit: UnitResult | null; onUnit: (u: UnitResult | null) => void }) {
  const dongs = r.buildings.map((b) => b.dong).filter((d): d is string => !!d);
  const [dong, setDong] = useState(dongs[0] || ""), [ho, setHo] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ho.trim() || busy) return;
    setBusy(true); setError(""); onUnit(null);
    try {
      const { unit: u } = await post<{ unit: UnitResult }>({ pnu: r.pnu, dong: dongs.length ? dong : r.building?.dong || "", ho });
      if (!u.exclusive && !u.prices.length) setError(u.failed.length ? "공공 자료를 잠시 불러오지 못했습니다. 다시 시도해 주세요." : "이 호수를 찾지 못했습니다. 동과 호수를 확인해 주세요.");
      else onUnit(u);
    } catch (x) { setError((x as Error).message); } finally { setBusy(false); }
  }
  return (
    <Card title="우리 집(호별) 면적·공시가격">
      <form onSubmit={submit} className="flex flex-wrap gap-2">
        {dongs.length > 0 && <select aria-label="동" value={dong} onChange={(e) => setDong(e.target.value)} className="h-11 min-w-24 rounded-xl border border-slate-300 bg-white px-3 text-base">{dongs.map((d) => <option key={d}>{d}</option>)}</select>}
        <input aria-label="호수" inputMode="numeric" value={ho} onChange={(e) => setHo(e.target.value)} placeholder="호수 (예: 505)" maxLength={10} className="h-11 min-w-0 flex-1 rounded-xl border border-slate-300 px-3 text-base sm:max-w-44" />
        <button disabled={busy || !ho.trim()} className="h-11 rounded-xl bg-slate-900 px-4 text-sm font-bold text-white disabled:opacity-40">{busy ? "조회 중" : "조회"}</button>
      </form>
      {error && <p role="alert" className="mt-2 text-sm text-rose-600">{error}</p>}
      {unit && <div className="mt-3">
        <Rows rows={([["세대", [unit.dong, unit.ho, unit.floor && `(${unit.floor})`].filter(Boolean).join(" ")], ["전용면적", unit.exclusive ? `${areaM2(unit.exclusive)} (${(unit.exclusive / 3.305785).toFixed(1)}평)` : ""], ["공용면적", unit.shared ? areaM2(unit.shared) : ""]] as [string, string][]).filter((x) => x[1])} />
        {otherArea(unit) && <p className="mt-2 rounded-lg bg-amber-50 p-2.5 text-xs leading-relaxed text-amber-900">공시가격에는 전용면적이 {areaM2(otherArea(unit)!)}로 적혀 있습니다. 대장 면적에 함께 쓰는 면적이 섞였을 수 있으니 원본을 확인하세요.</p>}
        {unit.prices.length > 0 && <ul className="mt-2 text-sm">{unit.prices.map((p) => <li key={p.year} className="flex justify-between border-b border-slate-100 py-1.5"><span className="text-slate-500">{p.year}년 공시가격</span><b>{wonText(p.price)}</b></li>)}</ul>}
      </div>}
    </Card>
  );
}

/** 앱 안의 브라우저처럼 clipboard 기능을 막아 둔 곳에서 쓰는 예비 방법 */
function copyOldWay(text: string) {
  const box = document.createElement("textarea");
  box.value = text;
  box.readOnly = true;
  box.style.cssText = "position:fixed;top:0;left:0;opacity:0";
  document.body.appendChild(box);
  box.select();
  box.setSelectionRange(0, text.length);
  const ok = document.execCommand("copy");
  box.remove();
  return ok;
}

/** 이 지번의 우리 단지 실거래. 전국 단지 목록을 읽어야 해 느릴 수 있으므로 대장을 먼저 보여 준 뒤 따로 부른다 */
function ComplexDeals({ r }: { r: RegisterResult }) {
  const [complex, setComplex] = useState<RegisterComplex | null>(null);
  useEffect(() => {
    let alive = true;
    post<{ complex: RegisterComplex | null }>({ pnu: r.pnu, address: r.address }, "/api/land-register/complex").then((x) => alive && setComplex(x.complex), () => undefined);
    return () => { alive = false; };
  }, [r]);
  return complex && <Link href={`/apt/${encodeURIComponent(complex.id)}`} className="block rounded-2xl border border-blue-200 bg-blue-50 p-4 text-sm">
    <b className="text-blue-900">{complex.name} 실거래가 보기 →</b>
    {complex.sale && <span className="mt-1 block text-slate-700">최근 매매 {complex.sale}</span>}
    {complex.jeonse && <span className="block text-slate-700">최근 전세 {complex.jeonse}</span>}
  </Link>;
}

function Result({ r, embedded, agent }: { r: RegisterResult; embedded: boolean; agent: boolean }) {
  const [unit, setUnit] = useState<UnitResult | null>(null), [copied, setCopied] = useState(""), [all, setAll] = useState(false);
  const text = registerText(r, unit);
  async function copy() {
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch { ok = copyOldWay(text); }
    setCopied(ok ? "복사했습니다" : "복사하지 못했습니다. 맨 아래 '복사될 글 미리 보기'에서 길게 눌러 복사해 주세요.");
    setTimeout(() => setCopied(""), 3000);
  }
  const fail = (name: string) => r.failed.includes(name);
  const land = r.land ? ([["지목", r.land.category], ["면적", r.land.area && `${areaM2(r.land.area)} (${Math.round(r.land.area / 3.305785).toLocaleString()}평)`], ["소유 구분", r.land.owner], ["이용상황", r.land.use], ["모양", r.land.shape], ["높낮이", r.land.slope], ["도로 접함", r.land.road]] as [string, string | null][]).filter((x): x is [string, string] => !!x[1]) : [];
  return (
    <div className="mt-5 space-y-3">
      <div className="rounded-2xl bg-slate-900 p-4 text-white sm:p-5">
        <p className="break-keep text-lg font-bold">{r.address}</p>
        {r.road && <p className="mt-0.5 break-keep text-sm text-slate-300">{r.road}</p>}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {agent ? <button type="button" onClick={copy} className="h-11 rounded-xl bg-white px-4 text-sm font-bold text-slate-900">확인설명서용으로 복사</button>
            : <Link href="/dashboard/realtor" className="inline-flex min-h-11 items-center rounded-xl border border-white/40 px-4 py-2 text-sm font-bold text-white">🔒 확인설명서용 복사 · 중개사 전용</Link>}
          <span role="status" className="text-sm text-amber-200">{copied}</span>
        </div>
      </div>
      {r.failed.length > 0 && <p role="alert" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{r.failed.join(", ")} 자료를 잠시 불러오지 못했습니다. 잠시 뒤 다시 조회해 주세요.</p>}
      {!embedded && <ComplexDeals r={r} />}
      {r.hasUnitPrices && <UnitLookup r={r} unit={unit} onUnit={setUnit} />}
      <Card title="건축물대장">
        {r.building && <Rows rows={buildingRows(r.building)} />}
        {!r.building && !r.buildings.length && (fail("건축물대장") ? <Empty text="잠시 불러오지 못했습니다." /> : <Empty text="이 지번에 등록된 건축물이 없습니다. 땅만 있거나, 대장이 다른 지번에 있을 수 있습니다." />)}
        {r.buildings.length > 0 && <div className="mt-3 overflow-x-auto"><table className="w-full whitespace-nowrap text-left text-sm">
          <thead className="text-xs text-slate-500"><tr><th className="py-1 pr-3">동</th><th className="pr-3">용도</th><th className="pr-3">층수</th><th className="pr-3">연면적</th><th>사용승인</th></tr></thead>
          <tbody>{(all ? r.buildings : r.buildings.slice(0, 5)).map((b, i) => <tr key={i} className="border-t border-slate-100"><td className="py-1.5 pr-3 font-semibold">{b.dong || b.name || "-"}</td><td className="max-w-40 truncate pr-3">{b.purpose || "-"}</td><td className="pr-3">{floorsText(b) || "-"}</td><td className="pr-3">{b.totalArea ? areaM2(b.totalArea) : "-"}</td><td>{b.approvalDate || "-"}</td></tr>)}</tbody>
        </table>
          {r.buildings.length > 5 && <button type="button" onClick={() => setAll(!all)} className="mt-2 h-10 text-sm font-semibold text-blue-700">{all ? "접기" : `${r.buildings.length}개 동 모두 보기`}</button>}
        </div>}
        <p className="mt-3 rounded-lg bg-amber-50 p-2.5 text-xs leading-relaxed text-amber-900">위반건축물 여부는 이 자료에 들어 있지 않습니다. 계약 전에 정부24에서 건축물대장 원본을 확인하세요.</p>
      </Card>
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <Card title="토지대장">{land.length ? <Rows rows={land} /> : <Empty text={fail("토지대장") ? "잠시 불러오지 못했습니다." : "등록된 토지 정보를 찾지 못했습니다."} />}</Card>
        <Card title="지적도"><CadastralMap pnu={r.pnu} /></Card>
      </div>
      <Card title="토지이용계획">
        {r.zones.length > 0 && <p className="mb-2 text-sm">용도지역 <b>{r.zones.join(", ")}</b></p>}
        {r.uses.length ? ["포함", "저촉", "접함"].map((rel) => {
          const rows = r.uses.filter((u) => u.relation === rel);
          return rows.length > 0 && <div key={rel} className="mt-3">
            <h4 className="text-sm font-bold text-slate-700">{rel} <span className="font-normal text-slate-500">{rel === "포함" ? "땅이 이 구역 안에 있음" : rel === "저촉" ? "땅 일부가 걸쳐 있음" : "바로 옆에 붙어 있음"}</span></h4>
            <ul className="mt-1 divide-y divide-slate-100 text-sm">{rows.map((u) => <li key={u.name} className="py-2"><b className="font-semibold text-slate-900">{u.name}</b>{u.help && <span className="mt-0.5 block break-keep text-slate-500">{u.help}</span>}</li>)}</ul>
          </div>;
        }) : <Empty text={fail("토지이용계획") ? "잠시 불러오지 못했습니다." : "등록된 내용이 없습니다."} />}
      </Card>
      <Card title="공시지가·주택가격">
        {r.landPrices.length > 0 && <ul className="text-sm">{r.landPrices.map((p) => <li key={p.year} className="flex justify-between border-b border-slate-100 py-1.5"><span className="text-slate-500">{p.year}년 개별공시지가</span><b>{p.price.toLocaleString()}원/㎡</b></li>)}</ul>}
        {r.housePrices.length > 0 && <ul className="mt-3 text-sm">{r.housePrices.map((p) => <li key={p.year} className="flex justify-between border-b border-slate-100 py-1.5"><span className="text-slate-500">{p.year}년 개별주택가격</span><b>{wonText(p.price)}</b></li>)}</ul>}
        {!r.landPrices.length && !r.housePrices.length && <Empty text={fail("개별공시지가") ? "잠시 불러오지 못했습니다." : "공시된 가격이 없습니다. 도로나 국유지는 공시하지 않는 경우가 많습니다."} />}
        {r.hasUnitPrices && <p className="mt-2 text-xs text-slate-500">아파트·빌라의 공시가격은 위의 호별 조회에서 확인할 수 있습니다.</p>}
      </Card>
      {agent && <details className="rounded-2xl border border-slate-200 bg-white p-4 text-sm"><summary className="cursor-pointer font-bold">복사될 글 미리 보기</summary><pre className="mt-3 whitespace-pre-wrap break-keep font-sans leading-relaxed text-slate-700">{text}</pre></details>}
      <div className="text-xs leading-relaxed text-slate-500">
        <p>{r.checkedAt.replaceAll("-", ".")} 조회 · 자료: 국토교통부 건축물대장정보, 국가공간정보(브이월드). 참고용이며 법적 효력이 없습니다. 소유자와 권리관계는 등기부등본으로 확인하세요.</p>
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-2">{ORIGINALS.map(([n, u]) => <a key={u} href={u} target="_blank" rel="noopener noreferrer" className="font-semibold text-blue-700 hover:underline">{n}</a>)}</p>
      </div>
    </div>
  );
}

/**
 * fixedAddress가 있으면(단지 상세) 검색창 없이 단추를 눌렀을 때만 그 주소를 조회한다.
 * agent: 중개사 대시보드는 사무소 로그인으로도 쓰므로 이용 중인지를 직접 알려 준다. 그 밖의 화면은 로그인한 계정의 멤버십을 따른다.
 */
export default function LandRegister({ fixedAddress, agent }: { fixedAddress?: string; agent?: boolean }) {
  const { features } = useMembership();
  const [q, setQ] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [parcels, setParcels] = useState<ParcelCandidate[]>([]), [result, setResult] = useState<RegisterResult | null>(null);
  const turn = useRef(0);

  async function run(job: (mine: number) => Promise<void>) {
    const mine = ++turn.current;
    setBusy(true); setError(""); setResult(null);
    try { await job(mine); } catch (e) { if (mine === turn.current) setError((e as Error).message); }
    finally { if (mine === turn.current) setBusy(false); }
  }
  async function open(pnu: string, mine: number) {
    const { register: r } = await post<{ register: RegisterResult }>({ pnu });
    if (mine !== turn.current) return;
    if (!r.failed.length && !r.land && !r.buildingCount && !r.uses.length) return setError("이 지번의 대장을 찾지 못했습니다. 합쳐지거나 나뉜 옛 지번일 수 있습니다.");
    setParcels([]); setResult(r);
  }
  const search = (query: string) => run(async (mine) => {
    setParcels([]);
    const found = await post<{ parcels: ParcelCandidate[]; exact: boolean }>({ q: query });
    if (mine !== turn.current) return;
    if (!found.parcels.length) return setError("주소를 찾지 못했습니다. 동과 지번까지(예: 대치동 316) 또는 도로명과 건물번호까지 입력해 주세요.");
    if (found.exact && found.parcels.length === 1) return open(found.parcels[0].pnu, mine);
    setParcels(found.parcels);
  });

  return (
    <div>
      {fixedAddress ? !result && <button type="button" disabled={busy} onClick={() => search(fixedAddress)} className="h-12 w-full rounded-xl bg-blue-700 px-5 text-sm font-bold text-white disabled:opacity-50 sm:w-auto">{busy ? "불러오는 중" : "대장·공시가격 불러오기"}</button>
        : <>
          <form onSubmit={(e) => { e.preventDefault(); if (q.trim().length > 1) search(q.trim()); }} className="flex gap-2">
            <input aria-label="주소" type="search" enterKeyHint="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="지번, 도로명, 건물 이름" maxLength={80} className="h-12 min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-4 text-base" />
            <button disabled={busy || q.trim().length < 2} className="h-12 shrink-0 rounded-xl bg-blue-700 px-5 font-bold text-white disabled:opacity-40">{busy ? "조회 중" : "조회"}</button>
          </form>
          {!result && !parcels.length && <div className="mt-3 flex flex-wrap gap-2">{SAMPLES.map((s) => <button key={s} type="button" onClick={() => { setQ(s); search(s); }} className="h-10 rounded-full border border-slate-300 bg-white px-3 text-sm text-slate-700">{s}</button>)}</div>}
        </>}
      {error && <p role="alert" className="mt-3 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
      {parcels.length > 0 && <div className="mt-4"><p className="text-sm font-bold text-slate-700">찾으시는 주소를 골라 주세요</p>
        <ul className="mt-2 space-y-2">{parcels.map((p) => <li key={p.pnu}><button type="button" disabled={busy} onClick={() => run((mine) => open(p.pnu, mine))} className="w-full rounded-xl border border-slate-200 bg-white p-3 text-left text-sm hover:border-blue-400">{p.name && <b className="block text-slate-900">{p.name}</b>}<span className="text-slate-700">{p.jibun}</span>{p.road && <span className="block text-slate-500">{p.road}</span>}</button></li>)}</ul></div>}
      {busy && <div aria-hidden className="mt-4 h-40 animate-pulse rounded-2xl bg-slate-100" />}
      {result && <Result key={result.pnu} r={result} embedded={!!fixedAddress} agent={agent ?? features.has("partner_register")} />}
    </div>
  );
}
