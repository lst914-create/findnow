// Read raw R2 identities separately from those that survive site filters.
const fs=require('node:fs');
const {read,keys,db}=require('./site-db-catalog.cjs');
const {identity,kind}=require('./site-official.cjs');
const {getDateWindow,matchesApartmentIdentity,resolveLawdCode,selectLatestTrade}=require('../src/lib/markerPriceLogic.ts');
const {readApartmentRows}=require('../src/lib/verifiedSales.ts');
const {transactionSites,siteAliases}=require('../src/lib/transactionSites.ts');
const {fromDate,years}=getDateWindow(60);
const sites=[...require('../src/lib/apartments-master.json'),...require('../src/lib/apartment-overrides.json'),...transactionSites].filter(t=>!siteAliases[t.id]);
const reverse=new Map();
for(const [alias,id] of Object.entries(siteAliases)){
 if(!reverse.has(id))reverse.set(id,[]);
 reverse.get(id).push(alias);
}
function archives(key){
 if(key.startsWith('repair:'))return JSON.parse(fs.readFileSync('.tools/repairs/'+key.slice(7)+'.json'));
 if(key.startsWith('verified:'))return read('transactions/verified-sales/v1/'+key.slice(9)+'.json.gz');
 const path=key.startsWith('unmatched:')?'unmatched/'+key.slice(10):'apartments/'+key;
 return years.flatMap(y=>read('transactions/'+path+'/'+y+'.json.gz'));
}
const label=r=>identity(r.lawd_code,r.umd_name,r.jibun_raw,r.apt_name_raw);
const valid=r=>kind(r.trade_type)&&r.deal_date>=fromDate&&!r.is_canceled&&!r.cancel_date&&r.price>0&&r.area_sqm>0;
async function main(){
 if(db.prepare('SELECT COUNT(*) AS n FROM archives').get().n!==keys.length)throw Error('Incomplete R2 snapshot');
 const reuse=process.argv.includes('--reuse');
 const refresh=process.argv.includes('--refresh-rtms');
 const update=id=>id.startsWith('rtms-')||require('../src/lib/site-repairs.json').imports[id];
 const groups=refresh?new Map(Object.entries(require('../.tools/db-visible.json'))):reuse?new Map(Object.entries(require('../.tools/db-identities.json'))):new Map();
 function count(r){
  const key=label(r);
  if(!groups.has(key))groups.set(key,{sale:0,right:0,visible:{},archives:{}});
  return groups.get(key);
 }
 if(!reuse)for(const k of keys)for(const r of read(k))if(valid(r)){
  const g=count(r),id=k.split('/')[2];
  g[kind(r.trade_type)]++;
  g.archives[id]=(g.archives[id]||0)+1;
 }
 if(!reuse)fs.writeFileSync('.tools/db-identities.json',JSON.stringify(Object.fromEntries(groups)));
 console.log('R2 identities',groups.size);
 const prices=refresh?require('../.tools/db-prices.json'):{};
 if(refresh)for(const g of groups.values())for(const id of Object.keys(g.visible))if(update(id))delete g.visible[id];
 for(const apt of sites){
  if(refresh&&!update(apt.id))continue;
  const id=apt.id,code=resolveLawdCode(apt);
  const rows=(await readApartmentRows(id,reverse.get(id)||[],years,archives)).filter(r=>matchesApartmentIdentity(r,apt,code));
  for(const r of rows)if(valid(r)){
    const v=count(r).visible;
    (v[id]??={sale:0,right:0})[kind(r.trade_type)]++;
  }
  const trade=type=>selectLatestTrade(rows,type,Number(apt.area_sqm||0),fromDate);
  prices[id]={sale:trade('매매'),jeonse:trade('전세'),wolse:trade('월세')};
 }
 fs.writeFileSync('.tools/db-visible.json',JSON.stringify(Object.fromEntries(groups)));
 fs.writeFileSync('.tools/db-prices.json',JSON.stringify(prices));
 console.log('Catalog',sites.length,'prices',Object.values(prices).filter(p=>p.sale).length);
}
module.exports={sites,archives,reverse,valid,label};
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
