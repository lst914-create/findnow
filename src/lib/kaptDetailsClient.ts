import type { Apartment } from "./apartments";

type Basics = Partial<Pick<Apartment,"approval_date"|"household_count"|"dong_count">>;

export async function fetchKaptDetails(apt: Pick<Apartment,"id"|"kapt_code">, signal?: AbortSignal) {
  const code = [apt.kapt_code, apt.id].map(v => v?.trim().match(/^(?:kapt-)?(A\d{6,10})$/i)?.[1]).find(Boolean);
  if (!code) return null;
  const response = await fetch("/api/kapt?kaptCode=" + code.toUpperCase(), { signal });
  if (!response.ok) return null;
  const json = await response.json();
  return json.success ? json.data ?? null : null;
}

export function withKaptBasics(apt: Apartment, live: Basics | null): Apartment {
  const date = live?.approval_date || apt.approval_date;
  return {
    ...apt,
    approval_date: date,
    built_year: Number(date?.match(/^\d{4}/)?.[0]) || apt.built_year,
    household_count: live?.household_count || apt.household_count,
    dong_count: live?.dong_count || apt.dong_count,
  };
}
