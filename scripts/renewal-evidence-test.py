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
