const {renewalTypes,renewalType}=require('../src/lib/renewalTypes.ts');
const regions='서울 경기 인천 부산 대전 대구 광주 울산 경남 충북 충남 전북 전남 경북 강원 세종 제주'.split(' ');
function region(s='',district=''){
 if(s==='전남광주통합특별시')return /^(동구|서구|남구|북구|광산구)$/.test(district)?'광주':'전남';
 return s.replace(/^(경상|충청|전라)(남|북)/,(_,a,b)=>a[0]+b).slice(0,2);
}
function coverage(projects,registry,geometry){
 const rows=new Map();
 for(const area of regions)for(const type of renewalTypes.slice(0,8))rows.set(area+type,{area,type,projects:0,withBoundary:0,pointOnly:0,missing:0,polygons:0});
 for(const p of Object.values(projects)){
  const r=rows.get(region(p.province,p.district)+renewalType(p.type));
  if(!r)continue;
  r.projects++;
  r[p.boundaries.length?'withBoundary':p.point?'pointOnly':'missing']++;
 }
 for(const [key,t] of Object.entries(registry)){
  const p=projects[t.uid],a=geometry.get(key)?.attributes;
  const area=region(a?.sido_name||p?.province,a?.sigg_name||p?.district);
  const r=rows.get(area+renewalType(t.type||p?.type));
  if(r)r.polygons++;
 }
 return [...rows.values()];
}
module.exports={coverage,region,regions};
