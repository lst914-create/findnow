"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { SIDO_LIST, SIGUNGU_MAP } from "@/lib/regionData";
import { LOST_KINDS, type LostFoundItem } from "@/lib/lostFoundTypes";
import type { NeighborPost } from "@/app/api/lost-found/route";

type ListResponse = {
  updatedAt: string | null;
  policeAvailable: boolean;
  portalAvailable: boolean;
  lostAvailable: boolean;
  total: number;
  kept: number;
  kindCounts: Record<string, number>;
  items: LostFoundItem[];
  posts: NeighborPost[];
};

const KIND_ICON: Record<string, string> = {
  휴대폰: "📱", 지갑: "👛", 가방: "👜", "카드·신분증": "💳", "현금·상품권": "💵", 전자기기: "🎧", "의류·잡화": "🧥", "서류·책": "📄", 열쇠: "🔑", 기타: "📦",
};
const SOURCE_LABEL: Record<LostFoundItem["source"], string> = { seoul: "서울 버스·택시", police: "경찰서", portal: "지하철·매장 등", lost: "경찰청 분실신고" };
const STATUS_STYLE: Record<LostFoundItem["status"], string> = {
  보관: "bg-emerald-50 text-emerald-700",
  수령: "bg-slate-100 text-slate-500",
  이관: "bg-amber-50 text-amber-700",
  신고: "bg-rose-50 text-rose-700",
};
const STATUS_LABEL: Record<LostFoundItem["status"], string> = { 보관: "보관 중", 수령: "주인이 찾아감", 이관: "경찰서로 넘김", 신고: "주인이 찾는 중" };

const dot = (d: string) => d.replaceAll("-", ".");
function daysAgo(d: string) {
  const diff = Math.floor((Date.now() - Date.parse(`${d}T00:00:00+09:00`)) / 86400_000);
  return diff <= 0 ? "오늘" : diff === 1 ? "어제" : `${diff}일 전`;
}

function HowToClaim({ item }: { item: LostFoundItem }) {
  const steps = item.source === "seoul"
    ? [
        `${item.keeper}${item.keeperPlace ? ` ${item.keeperPlace}` : ""}에 보관 중입니다. 회사 대표번호는 검색창에 "${item.keeper}"를 검색하면 나옵니다.`,
        "전화로 물건의 색·모양·안에 든 것을 말하고 내 물건이 맞는지 먼저 확인하세요.",
        "찾으러 갈 때는 신분증을 꼭 챙기세요. 본인 확인 후 돌려받을 수 있습니다.",
        "회사는 보통 7일 안에 경찰서로 넘깁니다. 오래됐다면 관할 경찰서에 문의하세요.",
      ]
    : item.source === "lost"
    ? [
        "잃어버린 사람이 경찰에 신고한 물건입니다. 이 물건을 주웠다면 가까운 경찰서나 지구대에 맡겨 주세요.",
        "맡기는 곳을 모르겠다면 경찰 민원전화 182에 문의하세요.",
        "보관 중인 물건이 아니므로 여기서 찾아갈 수는 없습니다.",
      ]
    : item.source === "portal"
    ? [
        `${item.keeper}에서 습득물로 등록했습니다. 방문 전에 그곳 대표번호로 아직 보관 중인지 확인하세요.`,
        "전화로 물건의 색·모양·안에 든 것을 말하고 내 물건이 맞는지 확인하세요.",
        "찾으러 갈 때는 신분증을 꼭 챙기세요.",
        "시간이 지나면 경찰서로 넘어갈 수 있습니다. 보관처에 없다면 경찰 민원전화 182에 문의하세요.",
      ]
    : [
        `${item.keeper}에 보관 중입니다. 방문 전에 경찰서 대표번호(182)로 보관 여부를 확인하세요.`,
        "물건의 특징(색·모양·안에 든 것)을 말하면 내 물건인지 확인해 줍니다.",
        "찾으러 갈 때는 신분증을 꼭 챙기세요.",
        "경찰서에 접수된 습득물은 6개월 동안 주인을 기다립니다.",
      ];
  return (
    <ol className="mt-3 space-y-1.5 rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-600">
      {steps.map((s, i) => (
        <li key={i} className="flex gap-2"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-900 text-[10px] font-black text-white">{i + 1}</span><span>{s}</span></li>
      ))}
    </ol>
  );
}

function ItemCard({ item, open, onToggle }: { item: LostFoundItem; open: boolean; onToggle: () => void }) {
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const url = `${window.location.origin}/lost-found?id=${encodeURIComponent(item.id)}`;
    try {
      if (navigator.share) await navigator.share({ title: `${item.name} 습득물`, url });
      else { await navigator.clipboard.writeText(url); setCopied(true); window.setTimeout(() => setCopied(false), 1500); }
    } catch { /* 공유 취소 */ }
  };
  return (
    <li id={`item-${item.id}`} className={`rounded-2xl border bg-white p-4 transition-shadow ${open ? "border-blue-300 shadow-md" : "border-slate-200 hover:shadow-sm"}`}>
      <button type="button" onClick={onToggle} className="flex w-full items-start gap-3 text-left" aria-expanded={open}>
        {item.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={item.image} alt="" className="h-14 w-14 shrink-0 rounded-xl object-cover" loading="lazy" />
        ) : (
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-2xl">{KIND_ICON[item.kind] || "📦"}</span>
        )}
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-1.5">
            <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-black ${STATUS_STYLE[item.status]}`}>{STATUS_LABEL[item.status]}</span>
            <span className="rounded-md bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-blue-700">{SOURCE_LABEL[item.source]}</span>
          </span>
          <span className="mt-1 block truncate text-[15px] font-black text-slate-900">{item.name}</span>
          <span className="mt-0.5 block text-xs text-slate-500">{item.kind} · {dot(item.date)} {item.source === "lost" ? "분실" : "습득"} ({daysAgo(item.date)})</span>
          <span className="mt-0.5 block truncate text-xs font-semibold text-slate-600">📍 {item.keeper}{item.keeperPlace ? ` · ${item.keeperPlace}` : ""}</span>
        </span>
        <span className="shrink-0 text-slate-300">{open ? "▲" : "▼"}</span>
      </button>
      {open && (
        <div>
          <HowToClaim item={item} />
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={share} className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">
              {copied ? "✓ 링크 복사됨" : "🔗 가족·친구에게 공유"}
            </button>
            <a href={`https://map.kakao.com/?q=${encodeURIComponent(item.keeper)}`} target="_blank" rel="noopener noreferrer" className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">
              {item.source === "lost" ? "🗺️ 잃어버린 곳 위치" : "🗺️ 보관처 위치·전화번호"}
            </a>
          </div>
        </div>
      )}
    </li>
  );
}

export default function LostFoundClient() {
  const router = useRouter();
  const params = useSearchParams();
  const [q, setQ] = useState(params.get("q") || "");
  const [query, setQuery] = useState(params.get("q") || "");
  const [sido, setSido] = useState(params.get("sido") || "전체");
  const [district, setDistrict] = useState(params.get("district") || "전체");
  const [kind, setKind] = useState(params.get("kind") || "");
  const [all, setAll] = useState(false);
  const [view, setView] = useState<"found" | "lost">(params.get("view") === "lost" ? "lost" : "found");
  const [data, setData] = useState<ListResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const [openId, setOpenId] = useState<string | null>(params.get("id"));
  const [shared, setShared] = useState<LostFoundItem | null>(null);

  // 공유 링크(?id=)로 들어오면 그 물건을 맨 위에 보여준다
  useEffect(() => {
    const id = params.get("id");
    if (!id) return;
    let active = true;
    fetch(`/api/lost-found?id=${encodeURIComponent(id)}`).then((r) => r.json()).then((d: { item: LostFoundItem | null }) => { if (active) setShared(d.item); }).catch(() => undefined);
    return () => { active = false; };
  }, [params]);

  const requestUrl = useMemo(() => {
    const sp = new URLSearchParams({ limit: "120" });
    if (query) sp.set("q", query);
    if (kind) sp.set("kind", kind);
    if (sido !== "전체") sp.set("sido", sido);
    if (sido !== "전체" && district !== "전체") sp.set("district", district);
    if (all) sp.set("all", "1");
    if (view === "lost") sp.set("view", "lost");
    return `/api/lost-found?${sp}`;
  }, [query, kind, sido, district, all, view]);

  useEffect(() => {
    let active = true;
    fetch(requestUrl)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: ListResponse) => { if (active) { setData(d); setFailed(false); } })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [requestUrl]);

  // 검색 조건을 주소에 남겨 공유·뒤로 가기가 되게 한다
  useEffect(() => {
    const sp = new URLSearchParams();
    if (query) sp.set("q", query);
    if (kind) sp.set("kind", kind);
    if (sido !== "전체") sp.set("sido", sido);
    if (sido !== "전체" && district !== "전체") sp.set("district", district);
    if (view === "lost") sp.set("view", "lost");
    const next = sp.toString();
    if (next !== window.location.search.replace(/^\?/, "") && !params.get("id")) router.replace(next ? `/lost-found?${next}` : "/lost-found", { scroll: false });
  }, [query, kind, sido, district, view, router, params]);

  const regionLabel = sido === "전체" ? "전국" : district === "전체" ? sido : `${sido} ${district}`;
  const regionalQuery = sido === "전체" ? "" : `?region=${encodeURIComponent(district === "전체" ? sido : `${sido} ${district}`)}`;
  const rankingScope = sido === "전체" ? "" : `?scope=${encodeURIComponent(district === "전체" ? sido : `${sido} ${district}`)}`;
  const loading = !data && !failed;
  const items = (data?.items || []).filter((it) => it.id !== shared?.id);

  return (
    <main className="min-h-screen bg-slate-50 pb-24 text-slate-800">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-3 px-4">
          <Link href="/" className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-600 text-sm font-black text-white">F</Link>
          <h1 className="text-base font-black sm:text-lg">우리 동네 분실물 찾기</h1>
          <Link href="/regional" className="ml-auto text-sm font-semibold text-slate-500 hover:text-slate-900">지역정보 →</Link>
        </div>
      </header>

      <div className="mx-auto max-w-5xl space-y-5 px-4 pt-5">
        {/* 검색 */}
        <section className="rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950 p-5 text-white sm:p-8">
          <p className="text-xs font-bold text-emerald-300">버스·택시·지하철·매장 습득물 · 이웃 제보</p>
          <h2 className="mt-1 text-2xl font-black leading-tight sm:text-3xl">잃어버린 물건,<br className="sm:hidden" /> 여기서 먼저 찾아보세요</h2>
          <form
            onSubmit={(e) => { e.preventDefault(); setQuery(q.trim()); }}
            className="mt-5 flex gap-2 rounded-2xl bg-white p-1.5"
          >
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="예: 검정 지갑, 아이폰, 에코백"
              className="min-w-0 flex-1 rounded-xl px-3 text-sm font-semibold text-slate-900 outline-none placeholder:text-slate-400"
              aria-label="물품 검색"
            />
            <button type="submit" className="shrink-0 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-black text-white hover:bg-emerald-700">찾기</button>
          </form>
          <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-300">
            {data && <span><b className="text-lg font-black text-white">{data.kept.toLocaleString()}</b>건 {view === "lost" ? "찾는 중" : "보관 중"} ({regionLabel})</span>}
            {data?.updatedAt && <span className="self-end">{new Date(data.updatedAt).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })} 갱신 · 하루 여러 번 새로 모읍니다</span>}
          </div>
        </section>

        {/* 필터 */}
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3 sm:p-4">
          {(data?.lostAvailable || view === "lost") && (
            <div className="grid grid-cols-2 gap-1 rounded-2xl bg-slate-100 p-1 text-sm font-bold sm:max-w-md" role="tablist" aria-label="보기 선택">
              {([["found", "주운 물건"], ["lost", "찾고 있는 물건"]] as const).map(([value, label]) => (
                <button key={value} type="button" role="tab" aria-selected={view === value} onClick={() => setView(value)} className={`rounded-xl py-2.5 ${view === value ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}>{label}</button>
              ))}
            </div>
          )}
          <div className="grid grid-cols-2 gap-2 sm:max-w-md">
            <select value={sido} onChange={(e) => { setSido(e.target.value); setDistrict("전체"); }} aria-label="시·도" className="w-full cursor-pointer rounded-2xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm font-semibold text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
              {SIDO_LIST.map((s) => <option key={s.code} value={s.code}>{s.code === "전체" ? "전국 전체" : `${s.name} (${s.fullName})`}</option>)}
            </select>
            <select value={district} onChange={(e) => setDistrict(e.target.value)} disabled={sido === "전체" || !SIGUNGU_MAP[sido]?.length} aria-label="시·군·구" className="w-full cursor-pointer rounded-2xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm font-semibold text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:cursor-not-allowed disabled:opacity-50">
              <option value="전체">시·군·구 전체</option>
              {(SIGUNGU_MAP[sido] || []).map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
          </div>
          <div className="flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
            {["", ...LOST_KINDS].map((k) => {
              const count = k ? data?.kindCounts[k] : undefined;
              return (
                <button key={k || "all"} type="button" onClick={() => setKind(k)} className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-bold ${kind === k ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
                  {k ? `${KIND_ICON[k]} ${k}` : "전체"}{count ? <span className="ml-1 opacity-70">{count}</span> : null}
                </button>
              );
            })}
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-500">
            <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} className="h-4 w-4 accent-emerald-600" />
            주인이 이미 찾아간 물건도 보기
          </label>
        </section>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="space-y-3">
            {shared && (
              <div>
                <p className="mb-2 text-xs font-black text-blue-700">🔗 공유받은 습득물</p>
                <ul><ItemCard item={shared} open={openId === shared.id} onToggle={() => setOpenId(openId === shared.id ? null : shared.id)} /></ul>
              </div>
            )}

            {data && view === "found" && !data.policeAvailable && (
              <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-800">
                {data.portalAvailable ? (
                  <>전국 <b>지하철·버스회사·공항·매장</b> 등이 최근 14일 동안 등록한 습득물과 서울 버스·택시 습득물이에요. 경찰서가 직접 보관 중인 물건은 경찰 민원전화 182에 문의해 주세요. 시·군·구를 골라도 시·도 전체가 나와요.</>
                ) : (
                  <>지금은 <b>서울 버스·택시 분실센터</b> 습득물만 보여드려요. 다른 지역은 경찰 민원전화 182에 문의해 주세요.</>
                )}
              </p>
            )}

            {view === "lost" && (
              <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs leading-5 text-rose-800">최근 7일 동안 주인이 경찰에 <b>분실신고</b>한 물건이에요. 주웠다면 가까운 경찰서나 지구대에 맡겨 주세요.</p>
            )}

            <div className="flex items-end justify-between">
              <p className="text-sm font-bold text-slate-700">
                {regionLabel}{kind ? ` · ${kind}` : ""}{query ? ` · "${query}"` : ""} <span className="text-emerald-700">{data ? `${data.total.toLocaleString()}건` : ""}</span>
              </p>
              <p className="text-[11px] text-slate-400">{view === "lost" ? "최근 분실일 순" : "최근 습득일 순"}</p>
            </div>

            {failed && <p className="rounded-2xl bg-white p-10 text-center text-sm text-slate-500">습득물을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</p>}
            {loading && <div className="space-y-2">{Array.from({ length: 6 }, (_, i) => <div key={i} className="h-24 animate-pulse rounded-2xl bg-white" />)}</div>}
            {data && items.length === 0 && (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
                <p className="text-3xl">🔍</p>
                <p className="mt-2 text-sm font-bold text-slate-700">조건에 맞는 습득물이 아직 없습니다</p>
                <p className="mt-1 text-xs text-slate-500">물품 이름을 짧게 바꾸거나 지역을 넓혀 보세요. 이웃에게 물어보는 것도 방법입니다.</p>
                <Link href="/community" className="mt-4 inline-block rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white">🔎 분실·발견 글 남기기</Link>
              </div>
            )}
            {items.length > 0 && (
              <ul className="space-y-2">
                {items.map((it) => <ItemCard key={it.id} item={it} open={openId === it.id} onToggle={() => setOpenId(openId === it.id ? null : it.id)} />)}
              </ul>
            )}
            {data && data.total > items.length + (shared ? 1 : 0) && (
              <p className="text-center text-xs text-slate-400">최근 {items.length}건만 보여드려요. 물품 종류나 검색어로 좁혀 보세요.</p>
            )}
          </div>

          <aside className="space-y-4">
            {/* 이웃 글 */}
            <section className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black text-slate-900">🏘️ 이웃이 올린 분실·발견</h3>
                <Link href="/community" className="text-[11px] font-bold text-emerald-700">글쓰기 →</Link>
              </div>
              {data && data.posts.length === 0 && (
                <p className="mt-3 text-xs leading-5 text-slate-500">아직 올라온 글이 없어요. 우리 단지 커뮤니티에 <b>🔎 분실·발견</b> 말머리로 남기면 이곳에도 함께 보입니다.</p>
              )}
              <ul className="mt-2 divide-y divide-slate-100">
                {data?.posts.map((p) => (
                  <li key={p.id} className="py-2.5">
                    <Link href={p.href} className="block hover:opacity-80">
                      <p className="truncate text-sm font-bold text-slate-800">{p.title}</p>
                      <p className="line-clamp-2 text-xs text-slate-500">{p.excerpt}</p>
                      <p className="mt-0.5 text-[11px] text-slate-400">{p.place ? `${p.place} · ` : ""}{p.createdAt}{p.comments ? ` · 댓글 ${p.comments}` : ""}</p>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>

            {/* 들어온 김에 */}
            <section className="rounded-2xl border border-slate-200 bg-white p-4">
              <h3 className="text-sm font-black text-slate-900">📍 {regionLabel} 둘러보기</h3>
              <div className="mt-3 grid grid-cols-2 gap-2 text-xs font-bold">
                <Link href={`/rankings${rankingScope}`} className="rounded-xl bg-blue-50 p-3 text-blue-800 hover:bg-blue-100">📈 실거래 신고가 TOP10</Link>
                <Link href={`/regional${regionalQuery}`} className="rounded-xl bg-amber-50 p-3 text-amber-800 hover:bg-amber-100">🍽️ 동네 맛집·명소</Link>
                <Link href="/search" className="rounded-xl bg-indigo-50 p-3 text-indigo-800 hover:bg-indigo-100">🏢 아파트 시세 찾기</Link>
                <Link href="/redevelopment" className="rounded-xl bg-emerald-50 p-3 text-emerald-800 hover:bg-emerald-100">🔨 재개발 지도</Link>
              </div>
            </section>

            {/* 잃어버렸을 때 */}
            <section className="rounded-2xl border border-slate-200 bg-white p-4 text-xs leading-5 text-slate-600">
              <h3 className="text-sm font-black text-slate-900">💡 물건을 잃어버렸다면</h3>
              <ul className="mt-2 list-disc space-y-1 pl-4">
                <li>버스·택시라면 카드 결제 내역으로 차량 회사를 먼저 찾으세요.</li>
                <li>지하철은 각 노선 운영사 유실물센터에 문의하세요.</li>
                <li>카드·신분증은 바로 분실 신고부터 하세요.</li>
                <li>며칠 뒤 경찰서로 넘어오는 경우가 많아 이 페이지를 다시 확인해 보세요.</li>
              </ul>
            </section>
          </aside>
        </div>

        <p className="px-1 text-[11px] leading-5 text-slate-400">
          출처: 서울 열린데이터광장 서울시 유실물 정보, 경찰청 유실물 정보. 개인정보 보호를 위해 물품 이름에 적힌 이름·전화번호·메모는 지우고 보여드립니다.
          실제 보관 여부는 보관처에 확인해 주세요.
        </p>
      </div>
    </main>
  );
}
