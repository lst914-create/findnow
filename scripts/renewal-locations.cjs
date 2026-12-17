const {region}=require('./renewal-coverage.cjs');
const {renewalType}=require('../src/lib/renewalTypes.ts');
const normalize=s=>s.normalize('NFKC').replace(/[\s·ㆍ]/g,'').replace(/^\(가칭\)/,'').replace(/(?:주택정비형|도시정비형|주택)?(?:소규모재건축|소규모재개발|가로주택정비|재건축|재개발)(?:정비)?(?:사업)?(?:조합)?$/,'').replace(/(?:정비)?구역$/,'');
// Keep block, phase and sub-district numbers. Only share uniquely owned official shapes.
function boundaryKey(s){
 return normalize(s).replace(/(?:조합|추진위원회)$/,'').replace(/(?:주택)?(?:재개발|재건축)(?:정비)?사업$/,'')
   .replace(/아파트지구특별계획구역/,'특별계획구역')
   .replace(/(?:재정비촉진|촉진|\(재촉\))(?:구역)?$/,'').replace(/구역$/,'')
   .replace(/동제(?=\d)/,'동').replace(/^제(?=\d)/,'');
}
function resolveLocations(projects,registry,apartments){
 const shapes=new Map();
 const index=new Map(),apts=new Map(),links=[];
 const key=(p,n)=>[region(p.province,p.district),p.district,normalize(n)].join('|');
 function put(m,k,v){if(!m.has(k))m.set(k,new Set());m.get(k).add(v)}
 for(const p of Object.values(projects)){
   if(!p.district||p.district.includes('미확인'))continue;
   for(const name of [p.name,...(p.aliases||[])]){
     put(index,key(p,name),p);
     if(!p.locationSource&&p.boundaries.length&&!/해제|취소|폐지|중단/.test(p.stage))
       put(shapes,key(p,boundaryKey(name))+'|'+renewalType(p.type),p);
   }
 }
 for(const a of apartments){
   if(!a.region||!a.name||!(a.lat>32&&a.lat<39&&a.lng>124&&a.lng<132))continue;
   const [province,district]=a.region.split(' ');
   if(!district)continue;
   const stem=normalize(a.name.replace(/아파트$/,''));
   for(const label of new Set([stem,a.district?.replace(/동$/,'')+stem])){
     put(apts,key({province,district},label),a);
   }
 }
 for(const p of Object.values(projects)){
   if(p.point||p.boundaries.length||!p.district||p.district.includes('미확인'))continue;
   const office=p.sources.some(s=>s.startsWith('busan-maintenance-api:'));
   const normalized=boundaryKey(p.name);
   const owners=shapes.get(key(p,normalized)+'|'+renewalType(p.type));
   if(!/준공|해제|폐지|취소|청산/.test(p.stage)&&owners?.size===1&&normalized.length>=3&&/[가-힣]/.test(normalized)&&renewalType(p.type)!=='기타'){
     const [owner]=owners;
     const parcel=t=>t.address?.replace(/\s/g,'').match(/([가-힣]+동(?:\d가)?산?\d+(?:-\d+)?)/)?.[1];
     const exact=parcel(p)&&parcel(p)===parcel(owner);
     if(owner.boundaries.some(k=>registry[k]?.uid===owner.id)&&(exact||(!p.address&&/\d/.test(normalized)))){
       for(const k of owner.boundaries.filter(k=>registry[k]?.uid===owner.id)){
         p.boundaries.push(k);
         (registry[k].relatedIds??=[]).push(p.id);
       }
       p.locationSource=owner.id;
       p.spatialEvidence=exact?'district-type-name-parcel':'district-type-numbered-name';
       links.push([p.id,owner.id,normalized]);continue;
     }
   }
   if(p.address&&!office)continue;
   const name=normalize(p.name),type=renewalType(p.type);
   if(!name||name.length<2||!/[가-힣]/.test(name))continue;
   const candidates=[...(index.get(key(p,name))||[])].filter(t=>!t.locationSource&&t!==p&&
     !p.sources.some(s=>t.sources.some(r=>s.split(':')[0]===r.split(':')[0]))&&
     (type===renewalType(t.type)||(!p.type&&p.sources.some(s=>s.startsWith('local-standard-national:')))));
   if(candidates.length===1){
     const t=candidates[0];
     if(t.locationSource||t.sources.some(s=>s.startsWith("busan-maintenance-api:"))||(!t.point&&!t.boundaries.length)||/해제|취소|폐지|중단/.test(t.stage))continue;
     if(name.length<3&&!/\d/.test(name)&&!p.type)continue;
     const keys=t.boundaries.filter(k=>registry[k]?.uid===t.id);
     if(!keys.length&&!t.point)continue;
     if(!p.type)p.type=t.type;
     p.locationSource=t.id;
     if(t.point)p.point={...t.point};
     for(const k of keys){
       p.boundaries.push(k);
       (registry[k].relatedIds??=[]).push(p.id);
     }
     links.push([p.id,t.id,name]);continue;
   }
   if(candidates.length||!type.includes('재건축'))continue;
   const building=name.match(/구역\(([^()]+)\)$/)?.[1]||name;
   if(!/아파트$|주공|연립|맨션|단지$|빌라/.test(building))continue;
   const stem=building.replace(/아파트$/,'');
   if(stem.length<4||/외\d|일대|일원|[,·]|^주공\d+단지$/.test(stem))continue;
   const matches=[...(apts.get(key(p,stem))||[])];
   if(matches.length!==1)continue;
   const a=matches[0];
   if(!a.built_year||a.built_year>new Date().getFullYear()-20)continue;
   p.locationSource=a.id;
   p.point={lat:a.lat,lng:a.lng,code:a.bjd_code||'',parcel:a.jibun_address||a.name};
   links.push([p.id,a.id,name]);
 }
 return links;
}
module.exports={resolveLocations};
