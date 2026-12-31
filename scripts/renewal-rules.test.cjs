const test=require('node:test');
const assert=require('node:assert/strict');
test('retain parcel identity across renames but separate districts and subnumbers',()=>{
 const {anchor}=require('./renewal-daily.cjs');
 const p={id:'national:a',province:'서울특별시',district:'서초구',type:'재개발',name:'가칭',address:'방배동 922-1'};
 assert(anchor(p));
 assert.equal(anchor(p),anchor({...p,name:'변경',id:'national:b'}));
 assert.notEqual(anchor(p),anchor({...p,address:'방배동 922'}));
 assert.notEqual(anchor(p),anchor({...p,district:'강남구'}));
 assert.equal(anchor({...p,address:'방배동 922 일대'}),undefined);
});
const {nameHit,status,address,clean}=require('./renewal-daily.cjs');
test('numbered zones remain distinct',()=>{
 assert(nameHit('장위제10구역 재개발사업','장위10구역'));
 assert(!nameHit('장위제10구역 재개발사업','장위1구역'));
 assert(!nameHit('신장위1구역 재개발사업','장위1구역'));
 assert.notEqual(clean('덕소5A구역'),clean('덕소5B구역'));
});
test('requests and amendments do not confirm a new stage',()=>{
 assert.equal(status('신림동 동의서 번호부여 요청'),null);
 assert.equal(status('정비구역 지정 공람'),null);
 assert.equal(status('부평2구역 관리처분계획 변경인가'),null);
 assert.equal(status('부평2구역 재개발사업 준공인가 및 공사완료 고시'),'준공');
 assert.equal(status('장위1구역 정비구역 해제 고시'),'해제');
});
test('include issuing district and preserve parcel subnumbers',()=>{
 assert.equal(address({title:'사업 공고(신림동 633-1번지)',issuer:'서울특별시 관악구 주택과'}),'서울특별시 관악구 신림동 633-1');
 assert.equal(address({title:'신림동 633번지',issuer:'서울특별시'}),undefined);
});
test('renames are dated once per source and do not mutate earlier snapshots',()=>{
 const {track}=require('./renewal-identity.cjs');
 const t={},past=[{source:'a',name:'가칭',day:'2026-01-01'}];
 track(t,'a','정식명','2026-02-01',past);
 track(t,'a','정식명','2026-03-01',past);
 assert.equal(past.length,1);
 assert.deepEqual(t.nameHistory.map(x=>x.name),['가칭','정식명']);
});
test('district changes keep an exact parcel ID and reject a different subnumber',()=>{
 const {restoreIds}=require('./renewal-identity.cjs');
 const id='incheon-maintenance-monthly:A',p={id,name:'송월',type:'재개발',province:'인천광역시',address:'송월동 12-16'};
 const archive={old:{...p,id:'old',boundaries:[],sources:['incheon-maintenance-monthly:B']}};
 const ids={};
 restoreIds([{...p,address:'송월동 12-17'}],{},ids,archive,{});
 assert.equal(ids[id],undefined);
 restoreIds([p],{},ids,archive,{});
 assert.equal(ids[id],'old');
});
test('only accept exact legal parcels, never office locations',()=>{
 const {query,valid}=require('./renewal-points.cjs');
 const t={province:'서울특별시',district:'강남구',address:'개포동 187번지 일대',sources:[],boundaries:[]};
 const q=query(t);
 assert.equal(q,'서울 강남구 개포동 187');
 assert(!query({...t,address:'개포동 187 및 189'}));
 assert(!query({...t,sources:['busan-maintenance-api:office']}));
 assert(!valid(q,{address:q+'-1',bjd:'1168010100',lat:37,lng:127}));
});
test('planned boundary requires unique containment, matching city and published area',()=>{
 const {connect}=require('./renewal-spatial.cjs');
 const t={id:'p',name:'미도아파트',type:'재건축',aliases:[],province:'경기도',district:'성남시',address:'수정구 단대동 182',sources:['ggDistrict:a'],boundaries:[],reports:[{source:'ggDistrict',stage:'예정구역',area:10913}]};
 const key='example',q='경기 성남시 수정구 단대동 182';
 const run=(area,lng=127.15)=>connect({projects:{p:structuredClone(t)},registry:{},markers:[],plans:[],locations:{[q]:{address:q,bjd:'4113110400',lat:37.45,lng}},known:new Map([[key,{verification:{area},verificationStatus:'경기 사업단계 검토'}]]),features:[{key,attributes:{alias:'정비예정구역',sido_cd:'41',std_sggcd:'41130',sigg_name:'성남시'},geometry:{type:'Polygon',coordinates:[[[127,37],[128,37],[128,38],[127,38],[127,37]]]}}]});
 assert.equal(run(10903).added,1);
 assert.equal(run(9900).added,0);
 assert.equal(run(10903,129).added,0);
});

test('national categories separate small projects and count geometry independently',()=>{
 const {coverage}=require('./renewal-coverage.cjs');
 const rows=coverage({a:{province:'경상남도',type:'소규모 재건축사업',boundaries:['b']}},{b:{uid:'a',type:'소규모재건축'}},new Map());
 assert.equal(rows.length,136);
 assert.equal(rows.find(r=>r.area==='경남'&&r.type==='소규모재건축').polygons,1);
 assert.equal(rows.find(r=>r.area==='경남'&&r.type==='재건축').projects,0);
});

test('allow a returned city subdivision only for an exact lookup of the same parcel',()=>{
 const {valid}=require('./renewal-points.cjs');
 const q='경기 부천시 원종동 276-2';
 const p={address:'경기 부천시 오정구 원종동 276-2',lat:37.5,lng:126.8,bjd:'4119600000',exactQuery:q};
 assert(valid(q,p));
 assert(!valid(q,{...p,address:p.address+'1'}));
 assert(!valid(q,{...p,exactQuery:undefined}));
});

test('unique municipal records can share a boundary, competing records cannot',()=>{
 const {resolveLocations}=require('./renewal-locations.cjs');
 const p={id:'a',province:'경기',district:'부천시',name:'원종3구역',sources:['national:a'],type:'재개발',boundaries:[]};
 const t={...p,id:'b',sources:['ggDistrict:b'],boundaries:['x']};
 const registry={x:{uid:'b'}};
 assert.equal(resolveLocations({p,t,c:{...t,id:'c'}},registry,[]).length,0);
 assert.equal(resolveLocations({p,t},registry,[]).length,1);
 assert.deepEqual(registry.x.relatedIds,['a']);
 assert.deepEqual(p.boundaries,['x']);
});
test('only an official site list can supply a representative parcel',()=>{
 const {query}=require('./renewal-points.cjs');
 const p={province:'인천광역시',district:'제물포구',address:'경동 40번지 및 율목동 10번지 일원',sources:['incheon-maintenance-monthly:b'],boundaries:[]};
 assert.equal(query(p),'인천 제물포구 경동 40');
});

test('Busan site detail replaces office for lookup and survives temporary feed loss',()=>{
 const {applyBusan}=require('./renewal-busan.cjs');
 const p={id:'p',name:'가야1',aliases:['가야1 재개발'],district:'부산진구',province:'부산',type:'재개발',address:'사무실',sources:['busan-maintenance-api:1']};
 const r={code:'BARA_01',name:'가야1',district:'부산진구',no:273,address:'가야동 410'};
 const opts={projects:{p},ids:{},day:'2026-12-17',add:(s,t,id)=>{assert.equal(id,'p');p.sources.push(s);return p}};
 const ledger=applyBusan({...opts,old:{},rows:{BARA_01:r}});
 assert.equal(require('./renewal-points.cjs').query({...p,boundaries:[]}),'부산 부산진구 가야동 410');
 assert.equal(applyBusan({...opts,old:{busanSites:ledger},rows:{}}).BARA_01.address,r.address);
});

test('notice requires matching issuer, legal number, and corroborated lot',()=>{
 const {enrich}=require('./renewal-evidence.cjs');
 const n={url:'https://www.eum.go.kr/web/gs/gv/gvGosiDet.jsp?seq=1',date:'2026-12-09',issuer:'부산광역시 남구',title:'재개발',number:'부산광역시 남구 고시 제2026-12호'};
 const key='eum:gvGosiDet.jsp?seq=1';
 const p={id:'p',district:'남구',province:'부산',aliases:['문현1'],notices:[key],boundaries:[]};
 const opts={incoming:{1:{...n,lots:['문현동 3'],parsed:[{lots:['문현동 3']}]}},legacy:[],projects:{p},registry:{},notices:{[key]:n},features:['남구','북구'].map(s=>({attributes:{mnum:s,dyear:'2026',dnum:'0012',sido_name:'부산광역시',sigg_name:s},key:s})),ref:{rows:[]}};
 const r=enrich(opts);
 assert.deepEqual(r.links[1].keys,['남구']);
 assert.equal(p.address,'문현동 3');
});
test('external candidates are scoped to municipality and never create a project',()=>{
 const {enrich}=require('./renewal-evidence.cjs');
 const opts={incoming:{},legacy:[],projects:{},registry:{},notices:{},features:[],ref:{rows:['11680','26140'].map(k=>({url:'https://jaegebal.com/regions/'+k,d:'서구',names:['현대1']}))}};
 const r=enrich(opts);
 assert.equal(Object.keys(r.candidates).length,2);
 assert.equal(Object.keys(opts.projects).length,0);
});

test('reverse evidence preserves phase numbers and rejects conflicting coordinates',()=>{
 const {reverse}=require('./renewal-reverse.cjs');
 const f={key:'zone:x',attributes:{sido_name:'서울',sigg_name:'중구',mnum:'x',alias:'중구11구역 재개발'},geometry:{type:'Polygon',coordinates:[[[126,36],[128,36],[128,38],[126,38],[126,36]]]}};
 const run=(n,lat)=>{
   const p={id:'t',province:'서울',district:'중구',name:n,aliases:[n],type:'재개발',stage:'착공',point:{lng:127,lat},boundaries:[]};
   const registry={};
   reverse({projects:{t:p},features:[f],registry,known:new Map(),markers:[],evidence:{refs:{}}});
   return registry[f.key]?.uid;
 };
 assert.equal(run('중구1',37),undefined);
 assert.equal(run('중구11',35),undefined);
 assert.equal(run('중구11',37),'t');
});

test('resolve duplicate source IDs by boundary, preserving phase and spatial conflicts',()=>{
 const {reconcile}=require('./renewal-consensus.cjs');
 const row=(id,extra={})=>({id,name:'장위10구역',district:'성북구',province:'서울특별시',type:'재개발',stage:'관리처분인가',sources:[],aliases:[],boundaries:[],...extra});
 const projects={
   a:row('a',{address:'서울특별시 성북구 장위동 68-37 일원',boundaries:['k']}),
   b:row('b',{address:'장위동 68-37',boundaries:['k']}),
   c:row('c',{name:'장위10재정비촉진'}),
   d:row('d',{name:'장위4구역',point:{lat:37.5,lng:127.5}}),
   e:row('e',{point:{lat:36,lng:127.5},locationSource:'other'}),
   f:row('f',{stage:'해제'}),g:row('g',{address:'장위동 68-38'})
 };
 const registry={k:{uid:'a'}},evidence={pendingProjects:{c:{}},links:{doc:{keys:['k'],ids:['a']}}};
 const options={projects,features:[{key:'k',geometry:{type:'Polygon',coordinates:[[[127,37],[128,37],[128,38],[127,38],[127,37]]]}}],plans:[],registry,markers:[],evidence};
 assert.deepEqual(reconcile(options).map(x=>x.id),['c']);
 assert.deepEqual(registry.k.relatedIds,['c']);
 assert.deepEqual(evidence.links.doc.ids,['a','c']);
 assert.deepEqual(evidence.pendingProjects,{});
 projects.c.boundaries=[];projects.b.boundaries=['k2'];registry.k2={uid:'b'};
 assert.equal(reconcile(options).length,0);
});

test('parcel area requires unique active site, district and clean notice',()=>{
 const {area,footprint}=require('./renewal-footprint.cjs');
 const geometry={type:'Polygon',coordinates:[[[127,37],[127.001,37],[127.001,37.001],[127,37.001],[127,37]]]};
 const size=area(geometry);
 assert(size>9800&&size<10000);
 function run(change={},title='',duplicate=false){
   const t={id:'a',district:'수원시',type:'재개발',name:'테스트1',stage:'착공',point:{code:'4111300000',parcel:'평동 1',lat:37.0005,lng:127.0005},reports:[{area:size}],boundaries:[],...change};
   const projects=duplicate?{a:t,b:{...t,id:'b'}}:{a:t};
   return footprint({projects,features:[{key:'k',geometry,attributes:{uname:'정비구역',sigg_name:'수원시',std_sggcd:'41110'}}],plans:[],known:new Map(),registry:{},markers:[],evidence:{docs:{d:{title}},links:{d:{ids:[]}},boundaryIndex:{a:{docs:['d'],features:{k:{status:'unmatched'}}}}}}).length;
 }
 assert.equal(run(),1);
 assert.equal(run({district:'성남시'}),0);
 assert.equal(run({reports:[{area:size*1.05}]}),0);
 assert.equal(run({stage:'준공'}),0);
 assert.equal(run({},'정비구역 해제'),0);
 assert.equal(run({},'',true),0);
});

test('merge attachment checkpoints without mixing revisions or losing completed work',()=>{
 const {mergeBatch}=require('./renewal-evidence.cjs');
 const a={url:'u',detailFingerprint:'one',files:['a','b'],parsed:[{path:'a'}]};
 const b={...a,parsed:[{path:'a'},{path:'b'},{path:'unknown'}]};
 assert.deepEqual(mergeBatch({k:a},{k:b}).k.parsed,[{path:'a'},{path:'b'}]);
 assert.equal(mergeBatch({k:a},{k:{...b,detailFingerprint:'two'}}).k,a);
 const done={...a,fingerprint:'one'};
 assert.equal(mergeBatch({k:done},{k:b}).k,done);
});

test('spatial database indexes across cells and validates municipal outlines',async()=>{
 const {materialize}=require('./renewal-geometry.cjs');
 const {queryGeometry,buildGeometry}=require('../src/lib/renewalGeometry.ts');
 const geometry={type:'Polygon',coordinates:[[[127,37],[127.2,37],[127.2,37.2],[127,37.2],[127,37]]]};
 const row={id:'p',geometry,date:'2026-01-01',url:'https://www.seoul.go.kr/notice'};
 const options=(lat)=>({features:[],plans:[],projects:{p:{point:{lng:127.1,lat},boundaries:[]}},view:{registry:{},markers:[]},municipal:[row]});
 const db=await materialize(options(37.1));
 assert.equal(queryGeometry(db,[127,37,127.2,37.2]).length,1);
 assert.equal(queryGeometry(db,[128,37,129,38]).length,0);
 assert.equal(queryGeometry(db,[127.15,37.15,127.16,37.16])[0].key,'municipal:p');
 await assert.rejects(materialize(options(38)),/outside/);
 assert.throws(()=>buildGeometry([{key:'bad',geometry:{type:'Polygon',coordinates:[[[1,1],[1,2],[2,2],[1,1]]]}}]));
});

test('land-use parcels link VWorld zones by manageNo and publish parcel outlines',async()=>{
 const {importRun,link,shapes}=require('./renewal-landuse.cjs');
 const {materialize}=require('./renewal-geometry.cjs');
 const square={type:'Polygon',coordinates:[[[127,37],[127.01,37],[127.01,37.01],[127,37.01],[127,37]]]};
 const project=(id,extra={})=>({id,name:id,type:'재개발',stage:'조합설립인가',boundaries:[],point:{lng:127.005,lat:37.005},...extra});
 const manageNo='64100004121020130006UDT1000023000',key='lt_c_ud602:'+manageNo+':abc';
 const run={links:[{id:'old',manageNo,keys:[key],checkedAt:'2026-12-18'}],
   shapes:[{id:'b',code:'UDK300',manageNo:'1UDK300x',designation:'소규모',geometry:square,lots:['1','2'],areaM2:5000,sha256:'a'.repeat(64),date:'2026-12-18',method:'landuse-parcels'}]};
 const projects={a:project('a'),b:project('b',{type:'가로주택정비'}),c:project('c',{stage:'준공'})};
 const {state,skipped}=importRun(undefined,run,{projects,redirects:{old:'a'},day:'2026-12-18'});
 assert.equal(skipped,0);
 assert.deepEqual(Object.keys(state.links),['a']);
 assert.throws(()=>importRun(undefined,{links:[],shapes:[{...run.shapes[0],date:'2027-01-01'}]},{projects,redirects:{},day:'2026-12-18'}));
 const registry={},markers=[projects.a,projects.b];
 const result=link({projects,registry,features:[{key,geometry:square}],markers,state});
 assert.deepEqual(projects.a.boundaries,[key]);
 assert.equal(registry[key].uid,'a');
 assert.equal(result.linked.length,1);
 assert.deepEqual(markers.map(t=>t.id),['b']);
 // 다른 사업이 이미 가진 도형이면 연결하지 않는다.
 const taken={a:project('a')};
 assert.equal(link({projects:taken,registry:{[key]:{uid:'z'}},features:[{key,geometry:square}],markers:[],state}).conflicts.length,1);
 assert.deepEqual(taken.a.boundaries,[]);
 // 공식 면적과 다르면(변경 고시 일부 등) 연결하지 않는다. square ≈ 0.98㎢
 const sized={links:{a:{...state.links.a,officialAreaM2:20000}},shapes:{}};
 assert.equal(link({projects:taken,registry:{},features:[{key,geometry:square}],markers:[],state:sized}).conflicts.length,1);
 assert.deepEqual(taken.a.boundaries,[]);
 assert.throws(()=>importRun(undefined,{links:[],shapes:[{...run.shapes[0],officialAreaM2:50}]},{projects,redirects:{},day:'2026-12-18'}),/mismatch/);
 const view={registry:{},markers:[{id:'b'}]};
 const db=await materialize({features:[],plans:[],projects,view,landuse:shapes({projects,state})});
 assert.equal(view.registry['landuse:b'].uid,'b');
 assert.deepEqual(projects.b.boundaries,['landuse:b']);
 assert.equal(view.markers.length,0);
 assert.ok(db);
 // 같은 관리번호를 두 사업이 주장하면 게시하지 않는다.
 const twice={...state,shapes:{b:state.shapes.b,d:{...state.shapes.b,id:'d'}}};
 assert.equal(shapes({projects:{b:project('b'),d:project('d')},state:twice}).length,0);
});

test('canonical IDs survive source order and retain phase, parcel and notice identity',()=>{
 const {canonicalize}=require('./renewal-canonical.cjs');
 function run(reverse,prior){
   const t=(id,name,lot)=>({id,name,address:'장위동 '+lot,type:'재개발',district:'성북구',province:'서울특별시',sources:[id],aliases:[name],stage:'착공',notices:[id],boundaries:['k']});
   const rows=[t('a','장위10구역','68-37'),t('b','장위10재정비촉진','68-37'),t('c','장위4구역','68-37'),t('d','장위10구역','99-38')];
   const d={projects:Object.fromEntries((reverse?rows.reverse():rows).map(x=>[x.id,x])),redirects:{legacy:'b'},identities:{b:'b'},anchors:{},addressIds:{},events:[{id:'b'}],notices:{},summary:{}};
   const v={registry:{k:{uid:'a',relatedIds:['b','c','d']}},markers:[]};
   const e={links:{doc:{ids:['a','b']}},candidates:{},pendingProjects:{},consensus:[],footprints:[],boundaryIndex:{}};
   assert.equal(canonicalize(d,v,e,prior),1);
   assert.deepEqual(e.links.doc.ids,['a']);
   assert.equal(d.redirects.legacy,'a');
   assert.equal(d.events[0].id,'a');
   assert.equal(d.identities.b,'a');
   assert.deepEqual(v.registry.k.relatedIds,['c','d']);
   assert.deepEqual(d.projects.a.notices,['a','b']);
   return d.redirects;
 }
 const first=run(false,{});
 assert.deepEqual(run(true,first),first);
});

test('hand-checked zones absorb their official record once and keep one site each',()=>{
 const {officialPairs}=require('./renewal-settle.cjs');
 const {canonicalize}=require('./renewal-canonical.cjs');
 const t=(id,sources,stage,extra={})=>({id,name:id,type:'재개발',district:'성북구',province:'서울특별시',sources,aliases:[id],stage,notices:[],boundaries:[],...extra});
 const projects={own:t('own',['site:z1'],'조합설립인가',{site:'z1',boundaries:['k1']}),plan:t('plan',['seoulPlan:1','seoulStats:2'],'착공',{type:'재개발(주택정비형)',boundaries:['k2'],reports:[{source:'seoulPlan',stage:'착공'}]}),other:t('other',['seoulPlan:9'],'착공')};
 const table={z1:{sources:['seoulPlan:1','seoulStats:2','seoulPlan:gone']},missing:{sources:['seoulPlan:9']}};
 assert.deepEqual(officialPairs(projects,table),[['own','plan']]);
 const real=require('../src/lib/zoneOfficial.json');
 const seen=Object.values(real).flatMap(x=>x.sources);
 assert.equal(new Set(seen).size,seen.length,'one official record per zone');
 real.z1=table.z1;
 try{
   const d={projects,redirects:{},identities:{},anchors:{},addressIds:{},events:[],notices:{},summary:{}};
   canonicalize(d,{registry:{k1:{uid:'own'},k2:{uid:'plan'}},markers:[],sites:{}},{links:{},candidates:{},pendingProjects:{},consensus:[],footprints:[],boundaryIndex:{}});
   assert.equal(d.redirects.plan,'own');
   assert.deepEqual(projects.own.boundaries.sort(),['k1','k2']);
   assert.equal(projects.own.reports[0].stage,'착공');
   assert.ok(projects.other);
 }finally{delete real.z1}
});

test('land-use manageNo merges the same zone registered twice and frees outlines held by notice-only records',()=>{
 const {link}=require('./renewal-landuse.cjs');
 const {canonicalize}=require('./renewal-canonical.cjs');
 const sq=(x,s)=>({type:'Polygon',coordinates:[[[x,37],[x+s,37],[x+s,37+s],[x,37+s],[x,37]]]});
 const {area}=require('./renewal-footprint.cjs');
 const t=(id,name,sources,boundaries=[],extra={})=>({id,name,type:'재개발',stage:'관리처분인가',district:'의왕시',province:'경기도',sources,aliases:[name],notices:[],boundaries,...extra});
 const features=[{key:'kA',geometry:sq(127,.002)},{key:'kB',geometry:sq(127.01,.004)},{key:'kC',geometry:sq(127.02,.003)}];
 const size=k=>area(features.find(f=>f.key===k).geometry);
 const projects={
   ga:t('ga','고천가구역',['ggDistrict:1']),na:t('na','고천나구역',['ggDistrict:2'],['kB']),
   stub:t('stub','의왕고천나구역',['municipal:1'],['kA','kB']),
   sae:t('sae','새말지구',['ggDistrict:3']),saeStub:t('saeStub','파주시금촌새말지구',['municipal:2'],['kC']),
 };
 const registry={kA:{uid:'stub'},kB:{uid:'na',relatedIds:['stub']},kC:{uid:'saeStub'}};
 const row=(id,k,official)=>({id,manageNo:'1UDT100'+id,keys:[k],checkedAt:'2026-12-18',officialAreaM2:official});
 const state={links:{ga:row('ga','kA',size('kA')*1.01),sae:row('sae','kC',size('kC'))},shapes:{}};
 const markers=[projects.ga,projects.sae];
 const r=link({projects,registry,features,markers,state});
 // 고시로만 만든 기록이 잡고 있던 고천가 도형을 고천가로 옮긴다.
 assert.deepEqual(r.moved,[{id:'ga',from:'stub',key:'kA'}]);
 assert.deepEqual(projects.ga.boundaries,['kA']);
 assert.deepEqual(projects.stub.boundaries,['kB']);
 assert.equal(registry.kA.uid,'ga');
 assert.deepEqual(r.sameZone,[{id:'sae',owner:'saeStub',key:'kC'}]);
 assert.deepEqual(markers.map(m=>m.id),['sae']);
 const d={projects,redirects:{},identities:{},anchors:{},addressIds:{},events:[],notices:{},summary:{}};
 const v={registry,markers:[{id:'sae'}],sites:{}};
 const e={links:{},candidates:{},pendingProjects:{},consensus:[],footprints:[],boundaryIndex:{}};
 assert.equal(canonicalize(d,v,e,{},r.sameZone),2);
 // 실제 사업 이름이 남는다.
 assert.equal(d.redirects.stub,'na');
 assert.equal(d.redirects.saeStub,'sae');
 assert.deepEqual(d.projects.sae.boundaries,['kC']);
 assert.equal(v.registry.kC.uid,'sae');
 assert.equal(v.markers.length,0);
 // 면적이 맞지 않으면 합치지 않는다.
 const far={links:{sae:row('sae','kC',size('kC')*1.3)},shapes:{}};
 const p2={sae:t('sae','새말지구',['ggDistrict:3']),saeStub:t('saeStub','파주시금촌새말지구',['municipal:2'],['kC'])};
 assert.equal(link({projects:p2,registry:{kC:{uid:'saeStub'}},features,markers:[],state:far}).sameZone.length,0);
 // 다른 시군구면 같은 구역 근거가 있어도 합치지 않는다.
 const p3={sae:t('sae','새말지구',['ggDistrict:3']),other:t('other','다른구역',['national:1'],['kC'],{district:'평택시'})};
 const d3={projects:p3,redirects:{},identities:{},anchors:{},addressIds:{},events:[],notices:{},summary:{}};
 assert.equal(canonicalize(d3,{registry:{kC:{uid:'other'}},markers:[],sites:{}},{...e,links:{},candidates:{}},{},[{id:'sae',owner:'other',key:'kC'}]),0);
});

test('zones rebuilt and occupied are found from apartment approval dates',()=>{
 const {completed}=require('./renewal-completed.cjs');
 const sq={type:'Polygon',coordinates:[[[127,37],[127.01,37],[127.01,37.01],[127,37.01],[127,37]]]};
 const inside={lat:37.005,lng:127.005},outside={lat:37.02,lng:127.02};
 const apt=(id,name,year,households=500,at=inside)=>({id,name,built_year:year,approval_date:year+'.06.30',household_count:households,...at});
 const run=(t,complexes,dyear='2010')=>{
   const projects={a:{id:'a',name:'가람1구역',stage:'',boundaries:['k'],...t}};
   completed({projects,registry:{k:{uid:'a'}},features:[{key:'k',geometry:sq,attributes:{dyear}}],complexes});
   return projects.a.completed;
 };
 // 지정 뒤 3년 넘게 지나 들어선 단지가 있고 예전 단지가 없으면 입주 완료.
 assert.deepEqual(run({},[apt('n','래미안가람',2016)]),{date:'2016-06-30',designated:2010,complexes:[{id:'n',name:'래미안가람',year:2016,households:500}]});
 assert.equal(run({},[apt('n','래미안가람',2016,500,outside)]),undefined);      // 구역 밖
 assert.equal(run({},[apt('n','래미안가람',2012)]),undefined);                  // 지정 직후(3년 미만)
 assert.equal(run({},[apt('n','가람빌라',2016,40)]),undefined);                 // 작은 건물
 assert.equal(run({},[apt('n','래미안가람',2016),apt('o','가람주공',1985)]),undefined); // 예전 단지가 남아 있음
 assert.equal(run({},[apt('n','가람1단지아파트',2016)]),undefined);             // 대상 단지 자체(연도 오류)
 assert.equal(run({},[apt('n','래미안가람',2016)],''),undefined);              // 지정 연도 모름
 assert.equal(run({stage:'조합설립인가'},[apt('n','래미안가람',2016)]),undefined); // 날짜 없는 착공 전 단계
 assert.equal(run({stage:'조합설립인가',stageDate:'2021-03-01'},[apt('n','래미안가람',2016)]),undefined); // 단지 뒤의 새 사업
 assert.ok(run({stage:'착공'},[apt('n','래미안가람',2016)]));
});

test('LH urban public housing districts become projects with their own outline',async()=>{
 const {importRun,apply,TYPE}=require('./renewal-lhzone.cjs');
 const {materialize}=require('./renewal-geometry.cjs');
 const sq={type:'Polygon',coordinates:[[[127,37],[127.01,37],[127.01,37.01],[127,37.01],[127,37]]]};
 const row={id:'11560LH2021001',name:'신길2 도심공공주택복합지구',province:'서울특별시',district:'영등포구',stage:'실시계획승인',designated:2021,geometry:sq,areaM2:60000,point:{lat:37.005,lng:127.005},date:'2026-12-22'};
 const state=importRun({},{rows:[row]},{day:'2026-12-22'});
 assert.throws(()=>importRun({},{rows:[{...row,date:'2027-01-01'}]},{day:'2026-12-22'}));
 assert.throws(()=>importRun({},{rows:[{...row,id:'bad'}]},{day:'2026-12-22'}));
 // 이번 수집에 빠진 지구는 지우지 않고 withdrawn으로 남긴다.
 assert.equal(importRun(state,{rows:[{...row,id:'11560LH2024001'}]},{day:'2026-12-22'})['11560LH2021001'].withdrawn,true);
 const projects={},ids={};
 const add=(source,p)=>{const id=ids[source]??='p1';return projects[id]??={id,...p,sources:[source],boundaries:[]}};
 const rows=apply({state,add}).map(r=>({...r,projectId:ids['lhzone:'+r.id]}));
 assert.equal(projects.p1.type,TYPE);
 assert.equal(require('../src/lib/renewalTypes.ts').renewalType(TYPE),'도심공공주택복합');
 // 인천 재개발 후보지·재정비촉진구역은 재개발로 분류해 지도에 나온다.
 for(const s of ['후보지1차','후보지2차','재정비촉진','재개발(재정비촉진)'])assert.equal(require('../src/lib/renewalTypes.ts').renewalType(s),'재개발');
 const view={registry:{},markers:[{id:'p1'}]};
 await materialize({features:[],plans:[],projects,view,lhzone:rows});
 assert.equal(view.registry['lhzone:11560LH2021001'].uid,'p1');
 assert.deepEqual(projects.p1.boundaries,['lhzone:11560LH2021001']);
 assert.equal(view.markers.length,0);
 assert.deepEqual(require('../src/lib/renewalStage.ts').normalizeRenewalStage('실시계획승인'),{status:'사업시행인가',closed:false});
 assert.deepEqual(require('../src/lib/renewalStage.ts').normalizeRenewalStage('지구지정'),{status:'정비구역지정',closed:false});
});

test('scope district spellings, preserve competing phases, and keep public aliases outside the source identity map',()=>{
 const {reconcileCatalog}=require('./renewal-gap.cjs');
 const projects={a:{id:'a',name:'능곡2구역',district:'고양덕양구',province:'경기도',aliases:[],sources:[],boundaries:['k']}};
 const c={name:'능곡2',province:'경기',district:'고양시 덕양구',matches:[]};
 const e={candidates:{ref:c,other:{...c,name:'능곡3',matches:[]}}};
 reconcileCatalog({projects},e,{registry:{k:{uid:'a'}}});
 assert.deepEqual(c.matches,['a']);
 assert.equal(c.status,'boundary');
 assert.deepEqual(e.candidates.other.matches,[]);
 assert.deepEqual(projects.a.sources,[]);
});
test('planning is a companion designation only for the same district, name and parcel',()=>{
 const {pairs,stages}=require('./renewal-gap.cjs');
 const a={name:'목동1단지',district:'양천구',province:'서울',type:'재건축',id:'a',address:'신정동 1',reports:[{stage:'착공'}]};
 const b={...a,id:'b',type:'신속통합기획',address:'신정동 2'};
 assert.equal(pairs({a,b},x=>x.address).length,0);
 b.address=a.address;
 assert.equal(pairs({a,b},x=>x.address).length,1);
 stages({a});assert.equal(a.stage,'착공');
});

test('settled pairs join the same project across sources but never different lots, kinds or finished namesakes',()=>{
 const {settlePairs}=require('./renewal-settle.cjs');
 const t=(id,name,type,extra={})=>({id,name,type,province:'서울특별시',district:'성북구',sources:[id+':1'],aliases:[name],notices:[],boundaries:[],stage:'조합설립인가',address:'',...extra});
 const run=list=>settlePairs(Object.fromEntries(list.map(x=>[x.id,x]))).map(p=>p.join('+')).sort();
 assert.deepEqual(run([t('seoulPlan','장위4','재개발',{address:'장위동 62-1'}),t('national','장위4구역','1)재개발(주택정비)')]),['seoulPlan+national']);
 assert.deepEqual(run([t('seoulPlan','장위4','재개발',{address:'장위동 62-1'}),t('seoulCleanup','장위4구역','재개발',{address:'장위동 99'})]),[]);
 assert.deepEqual(run([t('seoulPlan','장위4','재개발'),t('national','장위4','5)주거환경개선')]),[]);
 assert.deepEqual(run([t('seoulPlan','현대아파트','재건축',{address:'장위동 1-1'}),t('national','현대아파트','재건축')]),[]);
 assert.deepEqual(run([t('seoulPlan','장위4','재개발',{stage:'준공'}),t('seoulCleanup','장위4','재개발')]),[]);
 assert.deepEqual(run([t('seoulPlan','목동14단지','신속통합기획',{address:'신정동 331 일대'}),t('seoulCleanup','목동14단지','재건축',{address:'신정동 331'})]),['seoulPlan+seoulCleanup']);
});
test('settled stage follows official reports, ignores partial completion and only steps back on two newer records',()=>{
 const {settleStages,settleOutlines}=require('./renewal-settle.cjs');
 const run=(stage,reports,extra={})=>{const t={id:'a',name:'가',type:'재개발',stage,notices:[],boundaries:[],reports,...extra};settleStages({a:t});return [t.stage,t.stageDate]};
 assert.deepEqual(run('착공',[{source:'seoulPlan',stage:'준공',date:'2026-08-14'}]),['준공','2026-08-14']);
 assert.deepEqual(run('착공',[{source:'seoulPlan',stage:'준공(일부)',date:'2026-08-14'}]),['착공',undefined]);
 assert.deepEqual(run('착공',[{source:'local-standard-national',stage:'준공'}]),['착공',undefined]);
 const lower=[{source:'seoulPlan',stage:'조합설립인가',date:'2026-06-04'},{source:'seoulStats',stage:'조합설립'}];
 assert.deepEqual(run('착공',lower,{stageDate:'2024-02-08'}),['조합설립인가','2026-06-04']);
 assert.deepEqual(run('착공',lower.slice(0,1),{stageDate:'2024-02-08'}),['착공','2024-02-08']);
 assert.deepEqual(run('착공',lower,{stageDate:'2026-09-01'}),['착공','2026-09-01']);
 assert.equal(run('조합설립인가 추진중(연번부여)',[{source:'seoulCleanup',stage:'조합설립인가'}],{type:'가로주택정비'})[0],'조합설립인가 추진중(연번부여)');
 const p={a:{id:'a',name:'역촌1',stage:'',notices:['n'],boundaries:['k']},b:{id:'b',name:'나',stage:'',notices:[],boundaries:['k']},c:{id:'c',name:'다',stage:'',notices:[],boundaries:[]}};
 settleOutlines(p,{n:{title:'역촌1 주택재건축 정비사업 사업시행인가 고시',date:'2009-06-04'}});
 assert.deepEqual(Object.values(p).map(t=>[t.stage,t.stageSource]),[['사업시행인가','notice'],['정비구역지정','outline'],['',undefined]]);
});
test('places never read a zone number as a lot',()=>{
 const {lots}=require('./renewal-places.cjs');
 const t=(name,address='')=>({name,address,sources:['national:1']});
 for(const n of ['문화동6','효목1동7구역','도마·변동6-1','내동2구역'])assert.deepEqual(lots(t(n)),[]);
 assert.deepEqual(lots(t('사당동252-15일대 역세권활성화사업')).map(l=>[l.dong,l.main,l.sub]),[['사당동','252','15']]);
 assert.deepEqual(lots({...t('가야5','122-2'),sources:['busan-maintenance-api:1']}),[]);
});
