import {REGIONS,getSitemapApartments} from "@/lib/aptIndex";
import {dongPath} from "@/lib/dongUrl";
import {MIN_DONG_APTS} from "@/lib/indexability";
import {urlset,sitemapUnavailable} from "@/lib/sitemapXml";
export const dynamic="force-dynamic";
export async function GET(){
 try{
  const dates=new Map((await getSitemapApartments()).map(x=>[x.id,x.lastmod]));
  const groups=new Map<string,string>();
  const counts=new Map<string,number>();
  for(const r of REGIONS) for(const a of r.apts){
   const path=dongPath(r.code,a.district||"");
   const date=dates.get(a.id);
   if(path&&date) counts.set(path,(counts.get(path)||0)+1);
   if(path&&date&&date>(groups.get(path)||"")) groups.set(path,date);
  }
  return urlset(Array.from(groups,([path,lastmod])=>({path,lastmod})).filter(x=>(counts.get(x.path)||0)>=MIN_DONG_APTS));
 }catch(e){return sitemapUnavailable(e)}
}
