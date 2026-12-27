const {readDay,kstDay}=require('../src/lib/siteAnalytics.ts');
const {putR2JsonObject}=require('../src/lib/r2TransactionArchive.ts');
const base='https://findnow.co.kr';
const day=kstDay(Date.now()-86400000);
const report={day,checked:new Date().toISOString(),counts:{},samples:[],errors:[],google:null};
async function fetchText(url){
 if(new URL(url).origin!==base)throw Error('Unexpected host');
 const r=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(90000)});
 if(!r.ok)throw Error(url+' HTTP '+r.status);
 return r.text();
}
async function locs(url){
 const links=Array.from((await fetchText(url)).matchAll(/<loc>(.*?)<\/loc>/g),m=>m[1].replaceAll('&amp;','&'));
 if(!links.length)throw Error('Empty '+url);
 return links;
}
async function google(urls){
 if(!process.env.GSC_SERVICE_ACCOUNT_JSON){console.warn("::warning::GSC credentials missing, index inspection skipped");return;}
 const {client_email,private_key}=JSON.parse(process.env.GSC_SERVICE_ACCOUNT_JSON);
 const siteUrl=process.env.GSC_SITE_URL||base+'/';
 const encode=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
 const iat=Math.floor(Date.now()/1000),aud='https://oauth2.googleapis.com/token';
 const body=encode({alg:'RS256',typ:'JWT'})+'.'+encode({iss:client_email,scope:'https://www.googleapis.com/auth/webmasters.readonly',aud,iat,exp:iat+3600});
 const assertion=body+'.'+require('node:crypto').sign('RSA-SHA256',Buffer.from(body),private_key).toString('base64url');
 const token=await (await fetch(aud,{method:'POST',body:new URLSearchParams({assertion,grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer'})})).json();
 if(!token.access_token)throw Error('GSC auth failed');
 async function post(url,data){
  const r=await fetch(url,{method:'POST',headers:{Authorization:'Bearer '+token.access_token,'Content-Type':'application/json'},body:JSON.stringify(data)});
  if(!r.ok)throw Error('GSC HTTP '+r.status);
  return r.json();
 }
 report.google=await post('https://www.googleapis.com/webmasters/v3/sites/'+encodeURIComponent(siteUrl)+'/searchAnalytics/query',{startDate:kstDay(Date.now()-7*86400000),endDate:day,dimensions:['date']});
 const endpoint='https://www.googleapis.com/webmasters/v3/sites/'+encodeURIComponent(siteUrl)+'/searchAnalytics/query';
 for(const dimension of ['query','page']){
  const result=await post(endpoint,{startDate:kstDay(Date.now()-28*86400000),endDate:day,dimensions:[dimension],rowLimit:100});
  report.google[dimension]=result.rows||[];
 }
 if(report.errors.length||!urls.length)return;
 const size=1800;
 const offset=(Math.floor(Date.parse(day)/86400000)*size)%urls.length;
 const checked=[];
 for(let i=0;i<Math.min(size,urls.length);i++){
  const s={url:urls[(offset+i)%urls.length]};
  if(i)await new Promise(resolve=>setTimeout(resolve,220));
  const r=await post('https://searchconsole.googleapis.com/v1/urlInspection/index:inspect',{inspectionUrl:s.url,siteUrl});
  const status=r.inspectionResult?.indexStatusResult||{};
  checked.push({...s,index:status.verdict||'UNKNOWN',reason:status.coverageState,lastCrawl:status.lastCrawlTime,canonical:status.googleCanonical});
 }
 report.inspected=checked.length;
 report.passed=checked.filter(x=>x.index==='PASS').length;
 report.issues=checked.filter(x=>x.index!=='PASS').slice(0,30);
 await putR2JsonObject('seo/inspection/'+day+'.json.gz',checked);
}
(async()=>{
 const seen=new Set();
 const check=async fn=>{try{await fn()}catch(e){report.errors.push(e.message)}};
 await check(async()=>{
  const maps=await locs(base+'/sitemap.xml');
  for(const name of ['subscriptions','dongs','redevelopment','apt-1'])if(!maps.includes(base+'/sitemap-'+name+'.xml'))report.errors.push('Missing '+name);
  for(const map of maps)await check(async()=>{
   const links=await locs(map);
   report.counts[map.slice(base.length)]=links.length;
   for(const link of links){
    const key=decodeURI(new URL(link).href);
    if(new URL(link).origin!==base||seen.has(key))throw Error('Invalid or duplicate '+link);
    seen.add(key);
   }
   const url=links[Math.floor(Date.now()/86400000)%links.length];
   const html=await fetchText(url);
   const canonical=html.match(/<link[^>]*rel="canonical"[^>]*href="([^"]+)"/i)?.[1];
   const breadcrumb=html.includes('"BreadcrumbList"');
   report.samples.push({url,canonical,breadcrumb});
   if(/sitemap-(apt-\d+|regions|dongs|subscriptions)\.xml$/.test(map)&&(!breadcrumb||!/<h1[ >]/i.test(html)))report.errors.push('Missing title or breadcrumb '+url);
   if(!canonical||decodeURI(new URL(canonical).href)!==decodeURI(new URL(url).href)||/<meta[^>]*name="robots"[^>]*noindex/i.test(html))throw Error('Check indexing '+url);
  });
 });
 await check(async()=>{
  const {referrers}=await readDay(day);
  report.referralViews=Object.fromEntries(Object.entries(referrers).filter(([h])=>/(^|\.)(google\.com|google\.co\.kr|naver\.com|bing\.com|daum\.net)$/.test(h)));
 });
 await check(()=>google(Array.from(seen).sort().map(x=>new URL(x).href)));
 report.urls=seen.size;
 const json=JSON.stringify({...report,google:report.google?{connected:true}:null,issues:undefined},null,2);
 console.log(json);
 if(process.env.GITHUB_STEP_SUMMARY)require('fs').appendFileSync(process.env.GITHUB_STEP_SUMMARY,'    '+json.replaceAll('\n','\n    ')+'\n');
 if(process.argv.includes('--publish'))await putR2JsonObject('seo/daily/'+day+'.json.gz',report);
 if(report.errors.length)process.exitCode=1;
})();
