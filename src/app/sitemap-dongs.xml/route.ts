import {REGIONS,getSitemapApartments} from "@/lib/aptIndex";
import {dongPath} from "@/lib/dongUrl";
import {urlset,sitemapUnavailable} from "@/lib/sitemapXml";
export const dynamic="force-dynamic";
export async function GET(){
 try{
  const dates=new Map((await getSitemapApartments()).map(x=>[x.id,x.lastmod]));
  const groups=new Map<string,string>();
  for(const r of REGIONS) for(const a of r.apts){
   const path=dongPath(r.code,a.district||"");
   const date=dates.get(a.id);
   if(path&&date&&date>(groups.get(path)||"")) groups.set(path,date);
  }
  return urlset(Array.from(groups,([path,lastmod])=>({path,lastmod})));
 }catch(e){return sitemapUnavailable(e)}
}
