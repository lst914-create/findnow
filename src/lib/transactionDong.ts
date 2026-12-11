/** Compare abbreviated legal addresses only after matching parcel and apartment name. */
export function equivalentTransactionDong(left: unknown, right: unknown): boolean {
  const compact = (value: unknown) => String(value || "").replace(/\s/g, "");
  const a = compact(left);
  const b = compact(right);
  if (!a || !b) return false;
  if (a === b) return true;
  const longer = a.length > b.length ? a : b;
  const shorter = longer === a ? b : a;
  if (shorter.endsWith("리") && longer.endsWith(shorter)) {
    return /[읍면]$/.test(longer.slice(0, -shorter.length));
  }
  return a.replace(/\d+동$/, "동") === b.replace(/\d+동$/, "동");
}
