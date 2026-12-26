"use client";

import { useDeferredValue, useEffect, useId, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Apartment } from "@/lib/apartments";
import { loadAllApartments } from "@/lib/aptCatalog";
import { squashName, suggestApartments } from "@/lib/aptNameMatch";

/**
 * 단지 이름 자동완성이 붙은 검색 입력칸. 이름과 지역을 함께 보여 주고, 고르면 바로 단지 상세로 간다.
 * 부모 form 안에 넣어 쓰며, 목록은 가장 가까운 relative 부모(검색 상자) 바로 아래에 펼쳐진다.
 */
export default function ApartmentAutocompleteInput({ value, onChange, placeholder, className }: {
  value: string; onChange: (value: string) => void; placeholder?: string; className?: string;
}) {
  const router = useRouter();
  const listId = useId();
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const query = useDeferredValue(value);
  const [catalog, setCatalog] = useState<Apartment[] | null>(null);
  // 검색칸을 누르는 순간 전국 단지 목록을 받기 시작한다. 이어지는 검색도 같은 목록을 쓴다.
  const wantCatalog = () => { if (!catalog) void loadAllApartments().then(setCatalog, () => undefined); };
  const items = useMemo(() => (open && catalog ? suggestApartments(query, catalog, 8) : []), [open, query, catalog]);
  const shown = open && items.length > 0;

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!box.current?.contains(target) && target !== input.current) setOpen(false);
    };
    // 검색을 실행하면 목록을 닫는다
    const form = input.current?.form;
    const onSubmit = () => setOpen(false);
    document.addEventListener("pointerdown", close);
    form?.addEventListener("submit", onSubmit);
    return () => { document.removeEventListener("pointerdown", close); form?.removeEventListener("submit", onSubmit); };
  }, [open]);

  const go = (id: string) => { setOpen(false); router.push(`/apt/${encodeURIComponent(id)}`); };

  return (
    <>
      <input
        ref={input}
        type="text"
        inputMode="search"
        autoComplete="off"
        role="combobox"
        aria-label="아파트·지역·역 이름으로 검색"
        aria-expanded={shown}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={shown && active >= 0 ? `${listId}-${active}` : undefined}
        value={value}
        onChange={(e) => { onChange(e.target.value); setActive(-1); setOpen(true); wantCatalog(); }}
        onFocus={() => { setOpen(true); wantCatalog(); }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing || !shown) return; // 한글 조합 중에는 방향키·엔터를 가로채지 않는다
          if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => (i + 1) % items.length); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => (i <= 0 ? items.length - 1 : i - 1)); }
          else if (e.key === "Escape") setOpen(false);
          else if (e.key === "Enter" && items[active]) { e.preventDefault(); go(items[active].id); }
        }}
        placeholder={placeholder}
        className={className}
      />
      {shown && (
        <div ref={box} className="absolute inset-x-0 top-full z-50 mt-1.5 overflow-hidden rounded-2xl border border-slate-200 bg-white text-left shadow-xl">
          <ul id={listId} role="listbox" aria-label="단지 이름 추천" className="max-h-[55vh] overflow-y-auto py-1">
            {items.map((apt, i) => (
              <li key={apt.id} id={`${listId}-${i}`} role="option" aria-selected={i === active}>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => go(apt.id)}
                  onMouseEnter={() => setActive(i)}
                  className={`flex w-full items-center gap-2 px-4 py-2.5 text-left ${i === active ? "bg-brand-50" : ""}`}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold text-slate-900">{apt.name}</span>
                    <span className="block truncate text-xs text-slate-500">{apt.region} {apt.district}</span>
                  </span>
                  {squashName(apt.name) === squashName(query) && <span className="shrink-0 rounded-full bg-brand-50 px-2 py-0.5 text-[10px] font-bold text-brand-600">이름 일치</span>}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
