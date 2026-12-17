import {NextResponse} from 'next/server';
import {renewalView} from '@/lib/renewalView';
import {queryGeometry,readGeometry} from '@/lib/renewalGeometry';
import {boundaryMatchIdentity,loadBoundaryReviewOverrides} from '@/lib/redevelopmentBoundaryMatches';

export const dynamic='force-dynamic';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const bboxValue = searchParams.get("bbox");
  const coords = bboxValue?.split(",").map((value) => Number(value.trim()));

  if (
    !coords ||
    coords.length !== 4 ||
    coords.some((value) => !Number.isFinite(value)) ||
    coords[0] < 123 || coords[2] > 132 || coords[1] < 32 || coords[3] > 39 ||
    coords[0] >= coords[2] || coords[1] >= coords[3]
  ) {
    return NextResponse.json({ success: false, message: "유효하지 않은 지도 범위입니다.", features: [] }, { status: 400 });
  }

  const [minLng, minLat, maxLng, maxLat] = coords;
  try {
    const view=await renewalView();
    if(!view?.geometryKey)throw Error('No published geometry');
    const db=await readGeometry(view.geometryKey);
    const hidden=new Set(view.hidden);
    const entries=queryGeometry(db,coords).filter(r=>!hidden.has(r.key)).map(row=>{
      const layerId=row.key.split(':')[0].toUpperCase();
      const layerName=row.source==='VWorld'?(layerId==='LT_C_UD501'?'재개발구역':'정비구역'):row.source;
      const feature={type:'Feature',id:row.featureId||row.key,geometry:row.geometry,properties:row.attributes||{}};
      return {row,feature,layerId,layerName};
    });
    const overrides=await loadBoundaryReviewOverrides(entries.filter(x=>x.row.source==='VWorld'));
    const features=[];
    const layerCounts:Record<string,number>={};
    for(const item of entries){
      const {row,feature,layerId,layerName}=item;
      const id=row.source==='VWorld'?boundaryMatchIdentity(item):row.key;
      const saved=id?overrides[id]:undefined;
      const project=view.registry[row.key];
      const confirmed=saved?.reviewStatus==='confirmed';
      const site=confirmed?saved.matchedZoneId:project?.site;
      if(saved?.reviewStatus==='rejected'||(!site&&!project))continue;
      layerCounts[layerId]=(layerCounts[layerId]||0)+1;
      features.push({...feature,properties:{...feature.properties,
        __boundaryLayer:layerName,__boundaryLayerId:layerId,__boundaryKey:id||row.key,
        __source:row.source,__edition:row.edition,__reviewStatus:saved?.reviewStatus,
        __matchedZoneId:site||null,__project:confirmed?null:{...project,early:row.early??(project as {early?:boolean})?.early,url:row.url||project?.url}
      }});
    }
    return NextResponse.json({success:true,source:'찾아줘 정비사업 공간 DB',version:view.geometryKey.split('/').pop(),
      planCount:layerCounts.SEOUL||0,layerCounts,layerErrors:[],count:features.length,features,bbox:coords,
      noticeMarkers:view.markers.filter(({point:p})=>p.lng>=minLng&&p.lng<=maxLng&&p.lat>=minLat&&p.lat<=maxLat)});
  }catch(error){
    console.error('[renewal geometry]',error);
    return NextResponse.json({success:false,features:[],message:'정비구역 정보를 불러오지 못했습니다.'},{status:503});
  }
}
