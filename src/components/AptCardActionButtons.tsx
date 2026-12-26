"use client";

import React from "react";
import { useWatchlist } from "@/lib/watchlistStore";
import type { Apartment } from "@/lib/apartments";
import CompareButton from "@/components/compare/CompareButton";

interface Props {
  apt: Pick<Apartment, "id" | "name" | "region" | "district" | "price_min" | "price_max" | "area_pyeong">;
  className?: string;
}

export function AptCardActionButtons({ apt, className = "" }: Props) {
  const { watchlist, toggleWatchlist } = useWatchlist();

  const watched = watchlist.some((w) => w.aptId === apt.id);

  const handleToggleWatch = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    toggleWatchlist({
      aptId: apt.id,
      aptName: apt.name,
      region: apt.region,
      district: apt.district,
      priceAtSave: Math.round((apt.price_min + apt.price_max) / 2),
    });
  };

  return (
    <div className={`flex items-center gap-1.5 z-20 ${className}`}>
      {/* 관심 단지 버튼 */}
      <button
        type="button"
        onClick={handleToggleWatch}
        title={watched ? "관심 단지에서 제거" : "관심 단지에 저장"}
        className={`w-8 h-8 rounded-full flex items-center justify-center backdrop-blur-md transition-all shadow-sm ${
          watched
            ? "bg-rose-500 text-white scale-105 shadow-rose-500/30"
            : "bg-black/35 hover:bg-black/55 text-white/90 border border-white/25 hover:scale-105"
        }`}
      >
        <span className="text-sm leading-none">{watched ? "❤️" : "🤍"}</span>
      </button>

      {/* 단지 비교 버튼: 아이콘만으로는 알아보기 어려워 글자로 보여 준다 */}
      <CompareButton
        aptId={apt.id}
        className="h-8 rounded-full border border-white/25 bg-black/45 px-3 text-xs font-bold text-white shadow-sm backdrop-blur-md transition-all hover:bg-black/65 aria-pressed:bg-indigo-600"
      >
        {(selected) => (selected ? "✓ 비교" : "비교")}
      </CompareButton>
    </div>
  );
}

export default AptCardActionButtons;
