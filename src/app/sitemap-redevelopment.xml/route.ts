import { ledger, reportLabels } from "@/lib/renewalLedger";
import { isRichProject } from "@/lib/indexability";
import { projectPath } from "@/lib/renewalUrl";
import { sitemapUnavailable, urlset } from "@/lib/sitemapXml";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const db = await ledger();
    if (!db) throw new Error("Missing redevelopment ledger");
    const ids = Object.keys(db.projects).filter(id => !db.redirects?.[id]).sort();
    if (!ids.length || ids.some(id => !/^project:[a-f0-9]{32}$/.test(id))) {
      throw new Error("Invalid project index");
    }
    return urlset(ids.filter(id => isRichProject(db.projects[id], reportLabels)).map(id => ({ path: projectPath(id) })));
  } catch (error) {
    return sitemapUnavailable(error);
  }
}
