import runpy,io,zipfile,shapefile,pyproj,json,subprocess,sys
from PIL import Image,ImageDraw
e=runpy.run_path('scripts/renewal-evidence.py')
assert e['lots']('위치 가야동 410-11번지 일원')==['가야동 410-11']
im=Image.new('RGB',(500,500),'white')
ImageDraw.Draw(im).rectangle((100,100,400,400),outline='red',width=4)
b=io.BytesIO()
im.save(b,'PNG')
data=json.loads(subprocess.run([sys.executable,'scripts/renewal-evidence.py','--parse','도면.png'],input=b.getvalue(),capture_output=True,check=True).stdout)
assert len(data['raster'])==1 and 'wgs84Candidates' not in data
shp,shx,dbf=io.BytesIO(),io.BytesIO(),io.BytesIO()
with shapefile.Writer(shp=shp,shx=shx,dbf=dbf,shapeType=shapefile.POLYGON) as w:
    w.field('id','N')
    w.poly([[(127,37),(127,37.1),(127.1,37.1),(127.1,37),(127,37)]])
    w.record(1)
buf=io.BytesIO()
with zipfile.ZipFile(buf,'w') as z:
    z.writestr('a.shp',shp.getvalue())
    z.writestr('a.prj',pyproj.CRS.from_epsg(4326).to_wkt())
assert e['parse'](buf.getvalue(),'test.zip')['wgs84Candidates'][0]['type']=='Polygon'
print('parcel, pixel isolation and CRS polygon extraction OK')

from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
import requests
with TemporaryDirectory() as tmp:
    root=Path(tmp)
    ns=e['main'].__globals__
    items={str(i):dict(url='https://www.eum.go.kr/web/gs/gv/gvGosiDet.jsp?seq='+str(i),date='2026-12-01',number=str(i),title='주거환경개선',issuer='서울') for i in range(1,32)}
    (root/'municipal-updates.json').write_text(json.dumps(dict(items=items)),'utf8')
    calls=[]
    def detail(url,session):
        k=url.split('=')[-1]
        calls.append(k)
        return dict(number=k,date=items[k]['date'],body='',files=['/a.pdf','/b.pdf'])
    def fetch(f):
        assert len(calls)==31
        if f=='/b.pdf':
            r=requests.Response()
            r.status_code=429
            r.raise_for_status()
        return dict(file='a.pdf',sha256='ok')
    with patch.dict(ns,dict(root=root,detail=detail,fetch=fetch)),patch('time.sleep'):
        e['main']()
        state=json.loads((root/'notice-progress.json').read_text())
        assert state['stopped'] and state['details']==31 and state['completed']==0
        fetched=[]
        def recover(f):
            fetched.append(f)
            return dict(file=f,sha256='ok')
        ns['fetch']=recover
        e['main']()
        assert len(calls)==31 and len(fetched)==61
        assert json.loads((root/'notice-progress.json').read_text())['completed']==31
print('Full queue, throttling, checkpoint and attachment resume OK')
