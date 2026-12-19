"use client";

import { useEffect, useRef, useState } from "react";

/**
 * 도로명주소 검색 칸 — 카카오(다음) 우편번호 서비스. 키 발급·비용 없음, 검색은 카카오 서버에서 처리된다.
 * 주소 일부를 입력하고 검색하면 결과 목록이 열리고, 고르면 도로명주소 + 상세 주소로 나눠 채운다.
 */

export type PickedAddress = {
  zonecode: string;
  roadAddress: string;
  jibunAddress: string;
  buildingName: string;
  /** "경기 남양주시 다산동" 처럼 시도·시군구·법정동 */
  area: string;
};

type PostcodeData = {
  zonecode: string;
  roadAddress: string;
  jibunAddress: string;
  autoJibunAddress?: string;
  address: string;
  buildingName: string;
  apartment: "Y" | "N";
  bname: string;
  sido: string;
  sigungu: string;
};
type PostcodeCtor = new (options: { oncomplete: (data: PostcodeData) => void; width?: string; height?: string }) => {
  embed: (element: HTMLElement, options?: { q?: string; autoClose?: boolean }) => void;
};
type PostcodeWindow = Window & { kakao?: { Postcode?: PostcodeCtor }; daum?: { Postcode?: PostcodeCtor } };

const SCRIPT_SRC = "https://t1.kakaocdn.net/mapjsapi/bundle/postcode/prod/postcode.v2.js";
let scriptPromise: Promise<PostcodeCtor> | null = null;

function loadPostcode(): Promise<PostcodeCtor> {
  const w = window as PostcodeWindow;
  const ready = () => w.kakao?.Postcode ?? w.daum?.Postcode;
  const existing = ready();
  if (existing) return Promise.resolve(existing);
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = SCRIPT_SRC;
      script.async = true;
      script.onload = () => {
        const ctor = ready();
        if (ctor) resolve(ctor);
        else reject(new Error("주소 검색을 불러오지 못했습니다."));
      };
      script.onerror = () => { scriptPromise = null; reject(new Error("주소 검색을 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.")); };
      document.head.appendChild(script);
    });
  }
  return scriptPromise;
}

function buildRoadLine(data: PostcodeData) {
  const road = data.roadAddress || data.address;
  // 공동주택이면 건물명을 괄호로 붙인다 (우체국 표기 관례)
  const extra = data.buildingName && data.apartment === "Y" ? ` (${data.buildingName})` : "";
  return `${road}${extra}`;
}

export default function AddressSearchField({
  roadAddress,
  detail,
  onChange,
  required = false,
  className = "",
  inputClassName = "rounded-xl border border-slate-200 px-4 py-3",
}: {
  roadAddress: string;
  detail: string;
  onChange: (next: { roadAddress: string; detail: string; picked?: PickedAddress }) => void;
  required?: boolean;
  className?: string;
  inputClassName?: string;
}) {
  const [query, setQuery] = useState(roadAddress);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const detailRef = useRef<HTMLInputElement>(null);
  const embedRef = useRef<HTMLDivElement>(null);
  const searchFor = useRef("");
  const justPicked = useRef(false);

  // 주소를 고르면 상세 주소 칸이 새로 그려진 뒤 그 칸으로 커서를 옮긴다
  useEffect(() => {
    if (justPicked.current && roadAddress) {
      justPicked.current = false;
      detailRef.current?.focus();
    }
  }, [roadAddress]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    loadPostcode()
      .then((Postcode) => {
        if (cancelled || !embedRef.current) return;
        embedRef.current.innerHTML = "";
        new Postcode({
          width: "100%",
          height: "100%",
          oncomplete: (data) => {
            const line = buildRoadLine(data);
            setQuery(line);
            setOpen(false);
            justPicked.current = true;
            onChange({
              roadAddress: line,
              detail: "",
              picked: {
                zonecode: data.zonecode,
                roadAddress: line,
                jibunAddress: data.jibunAddress || data.autoJibunAddress || "",
                buildingName: data.buildingName,
                area: [data.sido, data.sigungu, data.bname].filter(Boolean).join(" "),
              },
            });
          },
        }).embed(embedRef.current, { q: searchFor.current || undefined, autoClose: false });
      })
      .catch((e: unknown) => { if (!cancelled) { setError(e instanceof Error ? e.message : "주소 검색을 불러오지 못했습니다."); setOpen(false); } });
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => { cancelled = true; window.removeEventListener("keydown", onKey); };
    // onChange는 부모가 매 렌더 새로 만들 수 있어 의존성에서 뺀다 — 검색창은 열릴 때 한 번만 그린다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  function openSearch() {
    setError("");
    searchFor.current = query.trim();
    setOpen(true);
  }

  return (
    <div className={`space-y-2 ${className}`}>
      <div className="flex gap-2">
        <input
          value={query}
          onChange={(e) => { setQuery(e.target.value); if (roadAddress) onChange({ roadAddress: "", detail }); }}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); openSearch(); } }}
          placeholder="도로명·건물명·지번 일부 입력 후 검색 (예: 판교역로 166, 반포자이)"
          aria-label="주소 검색어"
          required={required && !roadAddress}
          className={`min-w-0 flex-1 ${inputClassName} ${roadAddress ? "bg-slate-50" : ""}`}
        />
        <button type="button" onClick={openSearch} className="shrink-0 rounded-xl bg-slate-900 px-4 text-sm font-bold text-white hover:bg-slate-700">
          주소 검색
        </button>
      </div>
      {roadAddress && (
        <input
          ref={detailRef}
          value={detail}
          onChange={(e) => onChange({ roadAddress, detail: e.target.value })}
          maxLength={80}
          placeholder="상세 주소 (동·호수, 층 등)"
          aria-label="상세 주소"
          className={`w-full ${inputClassName}`}
        />
      )}
      {error && <p role="alert" className="text-xs font-semibold text-rose-600">{error}</p>}

      {open && (
        <div className="fixed inset-0 z-[1300] flex items-end justify-center bg-slate-900/40 sm:items-center" onClick={() => setOpen(false)}>
          <div role="dialog" aria-modal="true" aria-label="주소 검색" onClick={(e) => e.stopPropagation()}
            className="flex h-[80dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:h-[560px] sm:w-[480px] sm:rounded-3xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
              <p className="font-black text-slate-900">주소 검색</p>
              <button type="button" onClick={() => setOpen(false)} aria-label="주소 검색 닫기" className="grid h-8 w-8 place-items-center rounded-full text-slate-500 hover:bg-slate-100">✕</button>
            </div>
            <div ref={embedRef} className="relative flex-1">
              <p className="p-6 text-center text-sm text-slate-400">주소 검색을 불러오는 중…</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** 저장용 한 줄 주소: "도로명주소, 상세주소" */
export function joinAddress(roadAddress: string, detail: string) {
  return [roadAddress.trim(), detail.trim()].filter(Boolean).join(", ");
}
