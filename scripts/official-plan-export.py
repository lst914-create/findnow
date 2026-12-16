"""Build display geometries from Seoul's OA-22712 September 2026 SHP and codebook."""
import sys,json,io,zipfile,logging,collections
from pathlib import Path
sys.path.insert(0,'.tools/geolibs')
import shapefile,pyproj,openpyxl,shapely
from shapely.geometry import shape,mapping
def transform(fn,g):return shapely.transform(g,fn,interleaved=False)
logging.disable(logging.WARNING)
root=Path('.tools')
def load(f):return json.loads((root/f).read_text('utf8'))
db=load('reconciled.json')
active=load('active-zones.json')
z=zipfile.ZipFile(root/'plan.zip')
assert any('UQ120' in f for f in z.namelist())
def read(s):return z.read(next(f for f in z.namelist() if f.endswith('.'+s)))
book=openpyxl.load_workbook(io.BytesIO(read('xlsx')),read_only=True)
stages={v[2]:v[3] for v in book.worksheets[1].values if v[2]}
reader=shapefile.Reader(**{s:io.BytesIO(read(s)) for s in ('shp','shx','dbf')},encoding='cp949',encodingErrors='replace')
crs=pyproj.CRS.from_wkt(read('prj').decode())
to_local=pyproj.Transformer.from_crs(4326,crs,always_xy=True).transform
to_world=pyproj.Transformer.from_crs(crs,4326,always_xy=True).transform
def fix(g):return g if g.is_valid else g.buffer(0)
known=[b for b in db['boundaries'] if b['key'] in active['registry'] and b['attributes']['sido_cd']=='11']
existing=[fix(transform(to_local,shape(b['geometry']))) for b in known]
tree=shapely.STRtree(existing)
types={'BZ101':'신속통합기획','BZ102':'재개발','BZ103':'재개발','BZ104':'재건축','BZ105':'재건축','BZ201':'모아타운','BZ202':'가로주택정비','BZ204':'소규모재건축','BZ205':'소규모재개발'}
def duplicate(g,h):
    return min(g.area,h.area)>.78*max(g.area,h.area) and g.intersection(h).area>.85*max(g.area,h.area)
rows=[];geoms=[];audit=[]
for item in reader.iterShapeRecords():
    p=item.record
    code=p.SCLAS_CL
    if code not in types:continue
    stage=stages[p.PROPEL_CD]
    name=' '.join(p.DGM_NM.split())
    if not name or any(k in name+stage for k in ('해제','취소','존치','철회','보류','준공','실효','폐지')):continue
    g=fix(shape(item.shape.__geo_interface__))
    assert g.area>0 and g.geom_type in ('Polygon','MultiPolygon')
    early=code in ('BZ101','BZ201','BZ202','BZ204','BZ205') or p.PROPEL_CD in ('PP0201','PP0202','PP0203')
    row=dict(id='seoul:'+p.PRESENT_SN,sgg=p.SIGNGU_SE,name=name,type=types[code],stage=stage,code=code,early=early)
    rows.append(row);geoms.append(g)
index=shapely.STRtree(geoms)
out=[];keep=set()
for i in sorted(range(len(rows)),key=lambda i:(rows[i]['early'],rows[i]['code']=='BZ101',rows[i]['id'])):
    r,g=rows[i],geoms[i]
    parent=next((known[j]['key'] for j in tree.query(g) if duplicate(g,existing[j])),None)
    if not parent:parent=next((rows[j]['id'] for j in index.query(g) if j in keep and duplicate(g,geoms[j])),None)
    audit.append(dict(**r,duplicateOf=parent))
    if parent:continue
    keep.add(i)
    world=shapely.set_precision(transform(to_world,g),1e-7)
    assert world.is_valid and not world.is_empty and world.geom_type in ('Polygon','MultiPolygon')
    x,y,X,Y=world.bounds
    assert 126<x<X<128 and 37<y<Y<38
    out.append(dict(**r,bbox=world.bounds,geometry=mapping(world)))
assert len(set(r['id'] for r in out))==len(out)
print(len(rows),len(out),collections.Counter(r['type'] for r in out))
for name,data in [('plan-audit',audit),('plan-supplement',out)]:
    (root/(name+'.json')).write_text(json.dumps(data,ensure_ascii=False,separators=(',',':')),'utf8')
