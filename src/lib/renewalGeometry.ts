import {createHash} from 'node:crypto';
import {getR2JsonObject} from './r2TransactionArchive';

type Point=number[];
type Geometry={type:'Polygon';coordinates:Point[][]}|{type:'MultiPolygon';coordinates:Point[][][]};
type Outline={key:string;geometry:Geometry;attributes?:Record<string,string>;featureId?:string;early?:boolean;url?:string;source:string;edition:string};
type Store={rows:Outline[];cells:Record<string,number[]>;boxes:number[][]};
export const prefix='redevelopment/geometry/v1/';
function cells([w,s,e,n]:number[],fn:(cell:string)=>void){
  for(let x=Math.floor(w*10);x<=Math.floor(e*10);x++)
    for(let y=Math.floor(s*10);y<=Math.floor(n*10);y++)fn(x+':'+y);
}
export function buildGeometry(rows:Outline[]):Store{
  const db:Store={rows,cells:{},boxes:[]};
  const seen=new Set<string>();
  rows.forEach(({key,geometry:g},i)=>{
    if(!key||seen.has(key)||!['Polygon','MultiPolygon'].includes(g.type))throw Error('Invalid boundary '+key);
    seen.add(key);
    let w=180,s=90,e=-180,n=-90;
    for(const poly of g.type==='Polygon'?[g.coordinates]:g.coordinates){
      if(!poly.length)throw Error('Empty polygon');
      for(const ring of poly){
        if(ring.length<4||ring[0][0]!==ring.at(-1)?.[0]||ring[0][1]!==ring.at(-1)?.[1])throw Error('Open ring '+key);
        for(const [x,y] of ring){
          if(!Number.isFinite(x)||!Number.isFinite(y)||x<123||x>133||y<32||y>40)throw Error('Invalid coordinate');
          w=Math.min(w,x);s=Math.min(s,y);e=Math.max(e,x);n=Math.max(n,y);
        }
      }
    }
    if(w>=e||s>=n)throw Error('Empty extent');
    db.boxes.push([w,s,e,n]);
    cells([w,s,e,n],c=>(db.cells[c]??=[]).push(i));
  });
  return db;
}
export function queryGeometry(db:Store,bbox:number[]){
  const ids=new Set<number>(),[w,s,e,n]=bbox;
  cells(bbox,c=>db.cells[c]?.forEach(i=>ids.add(i)));
  return [...ids].filter(i=>{
    const [x,y,X,Y]=db.boxes[i];
    return x<=e&&X>=w&&y<=n&&Y>=s;
  }).map(i=>db.rows[i]);
}
let cached:{key:string;data:Promise<Store>}|undefined;
export async function readGeometry(key:string){
  if(!key.startsWith(prefix))throw Error('Invalid spatial version');
  if(cached?.key===key)return cached.data;
  const data=getR2JsonObject<Store|null>(key,null).then(db=>{
    if(!db||prefix+createHash('sha256').update(JSON.stringify(db)).digest('hex')+'.json.gz'!==key)throw Error('Spatial integrity failure');
    return db;
  }).catch(error=>{if(cached?.key===key)cached=undefined;throw error});
  cached={key,data};
  return data;
}
