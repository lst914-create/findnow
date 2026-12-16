const crypto=require('node:crypto');
function ringContains(r,[x,y]){
 let inside=false;
 for(let i=0,j=r.length-1;i<r.length;j=i++){
  const [a,b]=r[i],[c,d]=r[j];
  if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)inside=!inside;
 }
 return inside;
}
function prepare(g){
 const polygons=g.type==='Polygon'?[g.coordinates]:g.coordinates;
 let west=180,east=-180,south=90,north=-90;
 for(const [outer] of polygons)for(const [x,y] of outer){
 if(!(x>=124&&x<133&&y>=32&&y<41))throw Error('Unexpected coordinate');
 west=Math.min(west,x);east=Math.max(east,x);south=Math.min(south,y);north=Math.max(north,y);
 }
 return ({lat,lng})=>lng>=west&&lng<=east&&lat>=south&&lat<=north&&polygons.some(([outer,...holes])=>ringContains(outer,[lng,lat])&&!holes.some(h=>ringContains(h,[lng,lat])));
}
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const norm=s=>s.replace(/\(.*?\)|도시정비형|주택재개발|주택재건축|재정비촉진|재개발|재건축|정비사업|정비구역|구역|아파트|\s/g,'').replace(/사업$/,'');
function mentions(text,name){
 const n=norm(name);
 return n.length>=3&&new RegExp('(?<![가-힣0-9])'+n.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?![0-9])').test(text);
}
function parcel(n){
 const hits=[...new Set([...String(n.CN).matchAll(/([가-힣0-9]+동)\s*(산\s*)?(\d+(?:-\d+)?)\s*(?:번지|일대|일원)/g)].map(m=>m[1]+' '+(m[2]||'')+m[3]))];
 return hits.length===1?'서울특별시 '+hits[0]:null;
}
module.exports={prepare,norm,mentions,hash,parcel};
