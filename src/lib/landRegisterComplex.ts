import "server-only";
import { APARTMENTS_DATA } from "@/lib/apartments";
import { getAptSummary } from "@/lib/aptSummary";
import { manwonText } from "@/lib/aptSummaryTypes";
import type { RegisterComplex } from "@/lib/landRegisterTypes";

/** 단지의 대장을 찾을 때 쓸 주소 */
export function addressOfApt(id: string): string | null {
  const a = APARTMENTS_DATA.find((x) => x.id === id);
  return a?.jibun_address || a?.road_address || (a?.jibun ? `${a.region} ${a.district} ${a.jibun}` : null);
}

/** 같은 시군구·동·지번의 우리 단지를 찾아 최근 실거래를 함께 보여 준다 */
export async function complexAt(pnu: string, address: string): Promise<RegisterComplex | null> {
  if (pnu[10] === "2") return null;
  const jibun = `${Number(pnu.slice(11, 15))}${Number(pnu.slice(15)) ? `-${Number(pnu.slice(15))}` : ""}`, sgg = pnu.slice(0, 5);
  const apt = APARTMENTS_DATA.find((a) => (a.jibun || a.jibun_address?.trim().split(" ").at(-1)) === jibun
    && String(a.bjd_code || a.sgg_cd || "").slice(0, 5) === sgg && !!a.district && address.endsWith(` ${a.district} ${jibun}`));
  if (!apt) return null;
  const s = await getAptSummary(apt.id).catch(() => null);
  const text = (d?: { amount: number; areaSqm: number; date: string }) => (d ? `${manwonText(d.amount)} (전용 ${Number(d.areaSqm.toFixed(1))}㎡, ${d.date.replaceAll("-", ".")})` : null);
  return { id: apt.id, name: apt.name, sale: text(s?.sales[0]), jeonse: text(s?.jeonse[0]) };
}
