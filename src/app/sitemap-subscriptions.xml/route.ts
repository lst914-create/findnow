import { officialNotices } from "@/lib/subscriptionIndex";
import { isRecentNotice } from "@/lib/indexability";
import { sitemapUnavailable,urlset } from "@/lib/sitemapXml";
export const dynamic="force-dynamic";
export async function GET(){
  try {
    return urlset((await officialNotices()).filter(n=>isRecentNotice(n)).map(n=>({path:"/subscriptions/"+n.id+"-"+n.pblancNo})));
  } catch(e){return sitemapUnavailable(e)}
}
