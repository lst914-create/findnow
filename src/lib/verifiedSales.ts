import { matchesSiteArchive } from "./transactionSites";
import { readApartmentRowsWith } from "./verifiedSaleRows";

export { hasVerifiedSales } from "./verifiedSaleRows";

type Tail<T extends unknown[]> = T extends [unknown, ...infer R] ? R : never;
export const readApartmentRows = (...args: Tail<Parameters<typeof readApartmentRowsWith>>) => readApartmentRowsWith(matchesSiteArchive, ...args);
