import { createHash } from "node:crypto";
import { getR2JsonObject as read, putR2JsonObject as write } from "./r2TransactionArchive";

export const surveyRoot = "redevelopment/survey/v1/";
type Feature = {id:string;properties:Record<string,string>;geometry:{type:string;coordinates:unknown[]}};
type Point = {lng:number;lat:number;code:string};
export type SurveyJob = {expires:number;digest:string;addresses:string[]};
const digest=(data:unknown)=>createHash("sha256").update(JSON.stringify(data)).digest("hex");

const VWORLD_DOMAIN = new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://findnow.co.kr").hostname;

async function tile(layer:string,x=124,y=32,size=9):Promise<Feature[]> {
  if(size<0.01) throw Error("WFS subdivision limit");
  const params=new URLSearchParams({SERVICE:"WFS",REQUEST:"GetFeature",TYPENAME:layer,
    VERSION:"1.1.0",OUTPUT:"application/json",SRSNAME:"EPSG:4326",MAXFEATURES:"1000",
    BBOX:[y,x,y+size,x+size].join(","),KEY:process.env.VWORLD_API_KEY!,DOMAIN:VWORLD_DOMAIN});
  const res=await fetch("https://api.vworld.kr/req/wfs?"+params,{cache:"no-store",signal:AbortSignal.timeout(20000)});
  if(!res.ok) throw Error("WFS "+res.status);
  const data=await res.json();
  const list:Feature[]=data.features;
  if(!Array.isArray(list))throw Error("No WFS collection");
  if(list.length<1000&&list.length===Number(data.totalFeatures))return list;
  const half=size/2;
  const children=await Promise.all([tile(layer,x,y,half),tile(layer,x+half,y,half),tile(layer,x,y+half,half),tile(layer,x+half,y+half,half)]);
  const unique=new Map(children.flat().map(f=>[f.id,f]));
  if(unique.size!==Number(data.totalFeatures))throw Error("Incomplete WFS coverage");
  return [...unique.values()];
}

export async function survey(addresses:string[]){
  const errors:string[]=[];
  const scan=async()=>{
    if(!process.env.VWORLD_API_KEY)throw Error("WFS configuration");
    const layers=await Promise.all(["lt_c_ud501","lt_c_ud602"].map(async layer=>{
      const features=await tile(layer);
      if(!features.length)throw Error();
      return features.map(f=>{
        const first=(f.geometry.coordinates.flat(Infinity) as number[]).slice(0,2);
        if(!f.properties.mnum||!(first[0]>123&&first[0]<133&&first[1]>32&&first[1]<39))throw Error();
        return {key:[layer,f.properties.mnum,digest(f.geometry)].join(":"),featureId:f.id,attributes:f.properties,geometry:f.geometry};
      });
    }));
    const data=layers.flat().sort((a,b)=>a.key.localeCompare(b.key));
    const key=surveyRoot+digest(data)+".json.gz";
    const prev=await read<{key:string;count:number}|null>(surveyRoot+"current.json.gz",null);
    if(prev&&data.length<prev.count*.9)throw Error();
    if(prev?.key!==key){
      await write(key,data);
      if(digest(await read(key,null))!==digest(data))throw Error();
    }
    await write(surveyRoot+"current.json.gz",{key,count:data.length,checkedAt:new Date().toISOString()});
  };
  const locate=async()=>{
    if(!addresses.length)return;
    if(!process.env.KAKAO_REST_API_KEY)throw Error();
    const file=surveyRoot+"points.json.gz";
    const points=await read<Record<string,Point>>(file,{});
    for(const query of addresses.slice(0,30)){
      if(points[query]||!/^.{2,40} [가-힣\d]+ 산?\d+(-\d+)?$/.test(query))continue;
      const res=await fetch("https://dapi.kakao.com/v2/local/search/address.json?"+new URLSearchParams({query,analyze_type:"exact"}),
        {headers:{Authorization:"KakaoAK "+process.env.KAKAO_REST_API_KEY},signal:AbortSignal.timeout(4000)});
      if(!res.ok){errors.push("address");break}
      const {documents}=await res.json();
      const p=documents?.length===1?documents[0]:null;
      if(p?.address?.b_code&&p.address.main_address_no){
        Object.assign(points,{[query]:{exactQuery:query,lng:+p.x,lat:+p.y,code:p.address.b_code,bjd:p.address.b_code,address:p.address.address_name}});
      }else if(process.env.VWORLD_API_KEY){
        const params=new URLSearchParams({service:'address',request:'getcoord',type:'parcel',address:query,key:process.env.VWORLD_API_KEY,domain:VWORLD_DOMAIN});
        const res=await fetch('https://api.vworld.kr/req/address?'+params,{signal:AbortSignal.timeout(4000)});
        if(!res.ok){errors.push('address');break}
        const {response:v}=await res.json();
        if(v?.status!=='OK')continue;
        const code=v.refined?.structure?.level4LC?.slice(0,10);
        const address=v.refined?.text||'';
        const parts=query.split(' ');
        const lat=Number(v.result?.point?.y),lng=Number(v.result?.point?.x);
        if(/^\d{10}$/.test(code)&&lat>32&&lat<39&&lng>124&&lng<132&&
           address.split(' ')[0].startsWith(parts[0])&&address.split(' ').slice(1).join(' ')===parts.slice(1).join(' ')){
          Object.assign(points,{[query]:{exactQuery:query,lng,lat,code,bjd:code,address,source:'vworld'}});
        }
      }
    }
    await write(file,points);
  };
  await Promise.all([scan().catch(e=>{
    const reason=String(e?.message || "");
    errors.push(/^([A-Za-z ]*WFS[A-Za-z 0-9]*)$/.test(reason)?reason:"wfs "+(e instanceof Error?e.name:"unknown"));
  }),locate().catch(()=>errors.push("address"))]);
  return errors;
}
