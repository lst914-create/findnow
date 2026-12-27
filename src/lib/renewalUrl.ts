import type { Ledger } from "./renewalLedger";

export const projectPath = (id: string) => "/redevelopment/zone/" + id.replace(/^project:/, "");

export function resolveProject(db: Ledger, id: string) {
  const seen = new Set<string>();
  while (db.redirects?.[id]) {
    if (seen.has(id)) throw new Error("Circular project redirect");
    seen.add(id);
    id = db.redirects[id];
  }
  return db.projects[id];
}
