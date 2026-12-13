// node --env-file=.env.local --import tsx scripts/restore-rtms-sales.cjs remaining.jsonl cache-dir [--apply]
const fs = require('node:fs');
const {createHash} = require('node:crypto');
const {gunzipSync} = require('node:zlib');
const {getDateWindow,normalizeJibun} = require('../src/lib/markerPriceLogic.ts');
const {equivalentTransactionDong} = require('../src/lib/transactionDong.ts');
const {getR2JsonObject,putR2JsonObject} = require('../src/lib/r2TransactionArchive.ts');
const [input,dir,mode]=process.argv.slice(2);
const targets=fs.readFileSync(input,'utf8').trim().split('\n').map(JSON.parse);
const ledgerPath='src/lib/verified-sale-links.json';
const ledger=JSON.parse(fs.readFileSync(ledgerPath));
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const norm=s=>s.normalize('NFKC').toLowerCase().replace(/[\s·()]/g,'')
  .replace(/입주자대표회의$|관리사무소$/,'').replace(/아파트$/,'')
  .replace(/아이파크/g,'ipark').replace(/이편한세상/g,'e편한세상');
const parcels=new Map(),groups=new Map(),missing=[];
for(const t of targets){
  for(const [dong,lot] of t.ps){
    const key=t.code+'-'+normalizeJibun(lot);
    if(!parcels.has(key))parcels.set(key,[]);
    parcels.get(key).push({t,dong});
  }
}
const codes=new Set(targets.map(t=>t.code));
const {months}=getDateWindow(60);
for(const code of codes)for(const month of months){
  const path=dir+'/'+code+'-'+month+'.gz';
  if(!fs.existsSync(path)){missing.push(path);continue}
  const xml=gunzipSync(fs.readFileSync(path)).toString();
  for(const item of xml.match(/<item>[\s\S]*?<\/item>/g)||[]){
    const g=k=>(item.match(new RegExp('<'+k+'>(.*?)</'+k+'>'))?.[1]||'').trim().replaceAll('&amp;','&');
    const lot=normalizeJibun(g('jibun'));
    const hits=parcels.get(code+'-'+lot);
    if(!hits||!lot||lot==='0'||g('sggCd')!==code||g('cdealDay')||g('cdealType')==='O')continue;
    const name=g('aptNm'),year=Number(g('buildYear')),dong=g('umdNm');
    const owners=new Set(hits.filter(({t,dong:d})=>year>0&&Number(t.year)===year&&
      equivalentTransactionDong(d,dong)&&[t.name,...t.names].some(n=>n&&norm(n)===norm(name))).map(({t})=>t.id));
    if(owners.size!==1)continue;
    const [apt]=owners;
    const price=Number(g('dealAmount').replaceAll(',','')),area_sqm=Number(g('excluUseAr'));
    const day=g('dealDay').padStart(2,'0');
    if(!(price>0&&area_sqm>0&&Number(day)>0&&Number(day)<=31&&g('dealYear')+g('dealMonth').padStart(2,'0')===month))continue;
    const deal_date=month.slice(0,4)+'-'+month.slice(4)+'-'+day;
    const tuple=[code,dong,g('jibun'),name,year,null];
    const uid='sale-'+digest(tuple).slice(0,24);
    if(!groups.has(apt))groups.set(apt,{links:new Map(),rows:[],seen:new Map()});
    const group=groups.get(apt);
    group.links.set(uid,{uid,tuple,reason:'rtms-parcel-name-year',archives:['verified:'+apt]});
    const floor=g('floor')?Number(g('floor')):null;
    const base=digest([uid,deal_date,area_sqm,price,floor]);
    const ordinal=group.seen.get(base)||0;
    group.seen.set(base,ordinal+1);
    const id=digest([base,ordinal]);
    group.rows.push({id,source_record_id:id,apartment_id:apt,lawd_code:code,umd_name:dong,jibun_raw:g('jibun'),
      apt_name_raw:name,build_year:year,apt_seq:null,trade_type:'매매',deal_date,price,area_sqm,floor,is_canceled:false,source:'RTMSDataSvcAptTrade'});
  }
}
async function main(){
  const selected=targets.filter(t=>groups.has(t.id)&&!ledger[t.id]);
  console.log({missing:missing.length,selected:selected.length,rows:selected.reduce((n,t)=>n+groups.get(t.id).rows.length,0)});
  fs.writeFileSync(dir+'/selected.json',JSON.stringify(selected));
  if(mode!=='--apply')return;
  if(missing.length)throw Error('Incomplete source window');
  for(const {id} of selected){
    const {links,rows}=groups.get(id);
    const key='transactions/verified-sales/v1/'+id+'.json.gz';
    const prev=await getR2JsonObject(key,null);
    if(prev===null)await putR2JsonObject(key,rows);
    if(digest(await getR2JsonObject(key,null))!==digest(rows))throw Error('R2 conflict '+id);
    ledger[id]=[...links.values()];
  }
  fs.writeFileSync(ledgerPath,JSON.stringify(ledger,null,2)+'\n');
}
main().catch(e=>{console.error(e.message);process.exitCode=1});
