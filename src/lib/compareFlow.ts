"use client";

import { APARTMENTS_DATA, getCanonicalApartmentId, type Apartment } from "@/lib/apartments";

/** 비교 담기 흐름에서 지도·상세·하단 바가 서로 주고받는 신호. */
const PICK_EVENT = "chajwo-compare-pick";
const MAP_CARD_EVENT = "chajwo-map-card";

let byId: Map<string, Apartment> | null = null;
export function findApartment(id: string): Apartment | undefined {
  byId ??= new Map(APARTMENTS_DATA.map((a) => [a.id, a]));
  return byId.get(id) ?? byId.get(getCanonicalApartmentId(id));
}

export const compareHref = (ids: string[]) => `/compare?ids=${ids.map(encodeURIComponent).join(",")}`;

/** "무엇과 비교할까요?" 창을 연다. 하단 바가 아직 로딩 중이면 주소를 남겨 두었다가 뜨자마자 연다. */
let pendingPath = "";
export function openComparePicker() {
  pendingPath = window.location.pathname;
  window.dispatchEvent(new Event(PICK_EVENT));
}
export const pendingPickerPath = () => pendingPath;
export function onComparePicker(listener: () => void) {
  window.addEventListener(PICK_EVENT, listener);
  return () => window.removeEventListener(PICK_EVENT, listener);
}

/** 지도에서 단지 카드가 열려 있으면 하단 바를 숨겨 카드를 가리지 않게 한다. */
export const setMapCardOpen = (open: boolean) => window.dispatchEvent(new CustomEvent(MAP_CARD_EVENT, { detail: open }));
export function onMapCard(listener: (open: boolean) => void) {
  const handler = (e: Event) => listener(Boolean((e as CustomEvent).detail));
  window.addEventListener(MAP_CARD_EVENT, handler);
  return () => window.removeEventListener(MAP_CARD_EVENT, handler);
}

/** 받침에 맞춰 와/과를 붙인다. 한글로 끝나지 않으면 '와(과)'. */
export function withAnd(name: string): string {
  const code = name.charCodeAt(name.length - 1) - 0xac00;
  if (code < 0 || code > 11171) return `${name}와(과)`;
  return `${name}${code % 28 ? "과" : "와"}`;
}
