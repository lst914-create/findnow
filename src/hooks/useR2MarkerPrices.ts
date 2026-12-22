"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Apartment } from "@/lib/apartments";
import {
  fetchMarkerPrices,
  getCachedApartmentMarkerPricesMap,
  rememberApartmentMarkerPrices,
} from "@/lib/apartmentTransactionsClient";

export interface R2MarkerTrade {
  amount: number;
  monthlyRent: number;
  areaSqm: number;
  pyeong: number;
  dealDate: string;
  floor: number | null;
  /** 일반 매매가 없어 입주권·분양권 거래로 대신한 값 */
  rightsOnly?: boolean;
  /** 연립다세대 등 아파트가 아닌 유형으로 신고된 거래 */
  houseType?: string;
}

export interface R2MarkerPrices {
  sale: R2MarkerTrade | null;
  jeonse: R2MarkerTrade | null;
  wolse: R2MarkerTrade | null;
}

type MarkerPriceResponse = {
  prices?: Record<string, R2MarkerPrices | null>;
  resolvedIds?: string[];
};

/** Fetch the same R2-backed representative prices used by the map markers. */
export function useR2MarkerPrices(apartments: Apartment[]) {
  const requestKey = useMemo(
    () => apartments.map((apt) => `${apt.id}:${apt.area_sqm || 0}`).join("|"),
    [apartments],
  );
  const [prices, setPrices] = useState<Record<string, R2MarkerPrices | null>>({});
  const pricesRef = useRef<Record<string, R2MarkerPrices | null>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    const targets = apartments.filter((apt) => apt.id);
    if (!targets.length) {
      setLoading(false);
      setError(false);
      return () => { active = false; };
    }

    // 1. 지도/이전 조회에서 저장된 localStorage 캐시를 즉시 반영 (0초 표출)
    const cached = getCachedApartmentMarkerPricesMap(targets.map((apt) => apt.id));
    if (Object.keys(cached).length > 0) {
      const merged = { ...pricesRef.current, ...cached };
      pricesRef.current = merged;
      setPrices(merged);
    }

    // 2. 아직 캐시/메모리에 없는 단지 ID만 서버에 증분 요청
    const missing = targets.filter((apt) => pricesRef.current[apt.id] === undefined);
    if (missing.length === 0) {
      setLoading(false);
      setError(false);
      return () => { active = false; };
    }

    setLoading(true);
    setError(false);
    // 지역 묶음(GET·CDN 캐시)으로 먼저 받고, 지역 인덱스에 없는 단지만 POST로 계산한다.
    void fetchMarkerPrices(missing.map((apt) => ({ id: apt.id, region: apt.region, areaSqm: apt.area_sqm || 0 })))
      .then((data) => [{ batch: missing, data: data as MarkerPriceResponse }])
      .then((results) => {
      if (!active) return;
      const next: Record<string, R2MarkerPrices | null> = {};
      for (const { batch, data } of results) {
        const resolved = new Set(data.resolvedIds || []);
        for (const apt of batch) {
          next[apt.id] = resolved.has(apt.id) ? data.prices?.[apt.id] ?? null : null;
        }
      }
      rememberApartmentMarkerPrices(next);
      const merged = { ...pricesRef.current, ...next };
      pricesRef.current = merged;
      setPrices(merged);
      setError(false);
    }).catch((cause) => {
      if (!active) return;
      console.error("[Apartment cards] R2 marker price lookup failed:", cause);
      setError(true);
    }).finally(() => {
      if (active) setLoading(false);
    });

    return () => { active = false; };
  // requestKey captures the stable ID/area inputs; avoid refetching when only object identities change.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestKey]);

  return { prices, loading, error };
}
