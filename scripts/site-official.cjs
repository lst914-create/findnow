const fs=require('node:fs'),z=require('node:zlib'),{createHash}=require('node:crypto');
const {getDateWindow}=require('../src/lib/markerPriceLogic.ts');
const {LAWD_CODES}=require('../src/lib/publicDataApi.ts');
const {months}=getDateWindow(60);
const compact=s=>String(s||'').normalize('NFKC').replace(/\s/g,'');
const identity=(code,dong,lot,name)=>[code,compact(dong),compact(lot),compact(name)].join('|');
const kind=t=>t==='매매'?'sale':t==='입주권'||t==='분양권'?'right':'';
const hash=s=>createHash('sha256').update(s).digest('hex');
function* official(only){
 for(const [folder,type] of [['rtms','매매'],['rights','입주권']]){
  if(only&&kind(type)!==only)continue;
  for(const code of new Set(LAWD_CODES.map(d=>d.code)))for(const m of months){
   const file='.tools/'+folder+'/'+code+'-'+m+'.gz';
   if(!fs.existsSync(file)&&process.env.PARTIAL==='1')continue;
   const xml=z.gunzipSync(fs.readFileSync(file)).toString();
   for(const item of xml.match(/<item>[\s\S]*?<\/item>/g)||[]){
    const f={};
    for(const [,k,v] of item.matchAll(/<(\w+)>([^<]*)<\/\1>/g))f[k]=v.trim().replaceAll('&amp;','&').replaceAll('&lt;','<').replaceAll('&gt;','>');
    if(f.cdealDay||f.cdealType==='O')continue;
    const price=Number(f.dealAmount?.replaceAll(',','')),area_sqm=Number(f.excluUseAr);
    const day=f.dealDay?.padStart(2,'0');
    if(!(price>0&&area_sqm>0&&day>0&&day<=31&&f.dealYear+f.dealMonth?.padStart(2,'0')===m&&f.aptNm&&f.umdNm&&f.sggCd===code))continue;
    const key=identity(code,f.umdNm,f.jibun,f.aptNm);
    yield [key,{lawd_code:code,umd_name:f.umdNm,jibun_raw:f.jibun||'',apt_name_raw:f.aptNm,build_year:Number(f.buildYear)||null,
      trade_type:type,deal_date:m.slice(0,4)+'-'+m.slice(4)+'-'+day,price,area_sqm,floor:f.floor?Number(f.floor):null,
      ...(f.rgstDate?{registeredReplacement:true}:{}),ownership_gbn:f.ownershipGbn||null,is_canceled:false}];
   }
  }
 }
}
module.exports={identity,kind,hash,official,compact};
if(require.main===module){
 const groups=new Map();
 for(const [key,r] of official(process.argv[2])){
  const t=groups.get(key)||{key,code:r.lawd_code,dong:r.umd_name,lot:r.jibun_raw,name:r.apt_name_raw,year:r.build_year,sale:0,right:0};
  t[kind(r.trade_type)]++;groups.set(key,t);
 }
 console.log({identities:groups.size});
 fs.writeFileSync('.tools/official-'+(process.argv[2]||'all')+'.json',JSON.stringify([...groups.values()]));
}
