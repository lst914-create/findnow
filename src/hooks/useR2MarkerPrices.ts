"use client";

import { useEffect, useMemo, useState } from "react";
import type { Apartment } from "@/lib/apartments";
import { rememberApartmentMarkerPrices } from "@/lib/apartmentTransactionsClient";

export interface R2MarkerTrade {
  amount: number;
  monthlyRent: number;
  areaSqm: number;
  pyeong: number;
  dealDate: string;
  floor: number | null;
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

    setLoading(true);
    setError(false);
    const batches: Apartment[][] = [];
    for (let offset = 0; offset < targets.length; offset += 180) {
      batches.push(targets.slice(offset, offset + 180));
    }

    void Promise.all(batches.map(async (batch) => {
      const response = await fetch("/api/transactions/marker-prices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          months: 60,
          apartments: batch.map((apt) => ({ id: apt.id, areaSqm: apt.area_sqm || 0 })),
        }),
      });
      if (!response.ok) throw new Error(`R2 marker price request failed: ${response.status}`);
      return { batch, data: await response.json() as MarkerPriceResponse };
    })).then((results) => {
      if (!active) return;
      const next: Record<string, R2MarkerPrices | null> = {};
      for (const { batch, data } of results) {
        const resolved = new Set(data.resolvedIds || []);
        for (const apt of batch) {
          next[apt.id] = resolved.has(apt.id) ? data.prices?.[apt.id] ?? null : null;
        }
      }
      rememberApartmentMarkerPrices(next);
      setPrices((current) => ({ ...current, ...next }));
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
