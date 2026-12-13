import { createHash } from "node:crypto";

export function ownershipLabel(value: unknown) {
  const code = String(value ?? "").trim();
  if (["입", "입주권", "조합원입주권"].includes(code)) return "입주권";
  if (["분", "분양권"].includes(code)) return "분양권";
  return null;
}

export function ownershipKey(row: Record<string, unknown>) {
  const identity = [row.lawd_code, row.deal_date, row.umd_name, row.jibun_raw, row.apt_name_raw,
    Number(row.area_sqm), Number(row.floor), Number(row.price)];
  return createHash("sha256").update(identity.join("|")).digest("hex").slice(0,32);
}

export const ownershipPath = (code: string) => `transactions/rights-ownership/v1/${code}.json.gz`;
export type OwnershipIndex = { months: string[]; labels: Record<string, string> };
