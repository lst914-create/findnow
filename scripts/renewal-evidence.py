"""Collect official evidence only. Raster outlines remain in image coordinates."""
import json,io,re,zipfile,hashlib,sys,time,subprocess
from pathlib import Path
from bs4 import BeautifulSoup
import requests
from renewal_document import extract
root=Path('.tools')
def read(p):
    return json.loads(p.read_text('utf8')) if p.exists() else {}
def lots(text):
    text=' '.join(text.replace('－','-').split())
    return sorted(set(re.sub(r'\s+','',a)+' '+re.sub(r'\s+','',b) for a,b in re.findall(
        r'((?:[가-힣]+[읍면] )?[가-힣]+(?:동\d가|동|리))\s*(산?\s*\d{1,5}(?:\s*-\s*\d{1,5})?)\s*(?:번지|일원|일대)',text)))[:40]
def outlines(buf):
    import cv2,numpy as np
    from PIL import Image
    im=Image.open(io.BytesIO(buf))
    if im.width*im.height>50000000:return []
    im.thumbnail((2000,2000))
    hsv=cv2.cvtColor(np.asarray(im.convert('RGB')),cv2.COLOR_RGB2HSV)
    mask=cv2.inRange(hsv,(0,110,100),(9,255,255))|cv2.inRange(hsv,(170,110,100),(180,255,255))
    closed=cv2.morphologyEx(mask,cv2.MORPH_CLOSE,np.ones((5,5),np.uint8))
    contours,_=cv2.findContours(closed,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE)
    return [dict(size=im.size,pixels=cv2.approxPolyDP(c,2,True).reshape(-1,2).tolist()[:1500]) for c in sorted(contours,key=cv2.contourArea,reverse=True)[:4] if .015<abs(cv2.contourArea(c))/(im.width*im.height)<.93]
def parse(buf,name,depth=0):
    item=dict(file=name.split('/')[-1],sha256=hashlib.sha256(buf).hexdigest())
    if buf.startswith(b'PK'):
        z=zipfile.ZipFile(io.BytesIO(buf))
        if len(z.infolist())>1500 or sum(i.file_size for i in z.infolist())>80000000:raise ValueError('oversize')
        if not any(n.startswith('Contents/section') for n in z.namelist()):
            item['children']=[]
            for path in z.namelist()[:60]:
                if path.lower().endswith('.shp') and path[:-4]+'.prj' in z.namelist():
                    import shapefile,pyproj
                    from shapely.geometry import shape,mapping
                    from shapely.ops import transform
                    proj=pyproj.Transformer.from_crs(z.read(path[:-4]+'.prj').decode(),'EPSG:4326',always_xy=True)
                    reader=shapefile.Reader(shp=io.BytesIO(z.read(path)))
                    for sh in reader.iterShapes():
                        geo=transform(proj.transform,shape(sh.__geo_interface__))
                        if geo.geom_type in ('Polygon','MultiPolygon') and geo.is_valid and not geo.is_empty and 124<geo.bounds[0]<geo.bounds[2]<132 and 32<geo.bounds[1]<geo.bounds[3]<39:
                            item.setdefault('wgs84Candidates',[]).append(mapping(geo.simplify(.000001)))
                        if len(item.get('wgs84Candidates',[]))>=50:break
                elif not depth and re.search(r'\.(pdf|hwpx?|jpe?g|png)$',path,re.I):
                    try:item['children'].append(parse(z.read(path),path,1))
                    except Exception:item['children'].append({'file':path,'failed':True})
            return item
    if re.search(r'\.(png|jpe?g)$',name,re.I):item['raster']=outlines(buf)
    else:
        item['lots']=lots(extract(buf))
        if buf.startswith(b'%PDF') and re.search('도면|구역도|결정도|계획도',name):
            r=subprocess.run(['pdftoppm','-singlefile','-scale-to','1800','-png','-'],input=buf,capture_output=True,timeout=25)
            if r.stdout:item['raster']=outlines(r.stdout)
    return item
def detail(url):
    r=requests.get(url,timeout=15,allow_redirects=False)
    r.raise_for_status()
    s=BeautifulSoup(r.content.decode('cp949',errors='replace'),'html.parser')
    fields={t.get_text(strip=True):t.find_next_sibling('td').get_text(strip=True) for t in s.select('th.bg') if t.find_next_sibling('td')}
    return dict(number=fields.get('고시번호'),date=fields.get('고시일'),url=url,
        body=max([t.get_text(' ',strip=True) for t in s.select('td:not(.left)') if '고시' in t.text],key=len,default=''),
        files=re.findall(r"download\('/web/FileDownload.do',\s*'([^']+)'",str(s)))
def fetch(f):
    if not f.startswith('/') or '..' in f:raise ValueError()
    with requests.post('https://www.eum.go.kr/web/FileDownload.do',data={'file':f.encode('cp949')},timeout=25,stream=True,allow_redirects=False) as r:
        r.raise_for_status()
        b=bytearray()
        for chunk in r.iter_content(65536):
            b.extend(chunk)
            if len(b)>20000000:raise ValueError('oversize')
        result=subprocess.run([sys.executable,__file__,'--parse',f],input=bytes(b),capture_output=True,timeout=55,check=True)
        return json.loads(result.stdout)
def main():
    docs=read(root/'prior-evidence.json')
    out={}
    for path in (root/'municipal').glob('*.json'):
        d=read(path)
        if not d.get('number') or not d.get('date'):continue
        text=read(root/'municipal-text'/path.name)
        out[path.stem]=dict(url=d['url'],date=d['date'],number=d['number'],lots=lots(d.get('body','')),files=d['files'],parsed=[dict(file=text['file'],lots=lots(text['text']))] if text else [])
    items=read(root/'municipal-updates.json').get('items',{})
    tasks=[]
    for n in items.values():
        m=re.fullmatch(r'https://www.eum.go.kr/web/gs/gv/gvGosiDet.jsp\?seq=(\d+)',n['url'])
        if not m or not re.search('재개발|재건축|정비구역|가로주택|정비계획|모아타운',n['title']):continue
        k=m[1]
        fingerprint=hashlib.sha256(json.dumps(n,sort_keys=True).encode()).hexdigest()
        if docs.get(k,{}).get('fingerprint')!=fingerprint:tasks.append((n['date'],k,n,fingerprint))
    # Rotate the backlog so inaccessible notices cannot block all following items.
    tasks.sort(reverse=True)
    backlog=tasks[12:]
    start=(int(time.time()//86400)*11)%max(1,len(backlog))
    deadline=time.monotonic()+900
    for _,k,n,fp in tasks[:12]+(backlog[start:]+backlog[:start])[:12]:
        if time.monotonic()>deadline:break
        print('notice',k,flush=True)
        try:
            time.sleep(.45)
            d=detail(n['url'])
            if d['date']!=n['date'] or re.sub(r'\s','',d['number'] or '')!=re.sub(r'\s','',n['number']):continue
            parsed=[]
            for f in d['files']:
                if time.monotonic()>deadline:raise TimeoutError()
                if not re.search(r'\.(pdf|hwpx?|zip|png|jpe?g)$',f,re.I):continue
                time.sleep(.4)
                try:parsed.append(fetch(f))
                except requests.HTTPError:raise
                except Exception:parsed.append(dict(file=f,failed=True))
            out[k]=dict(url=n['url'],date=d['date'],number=d['number'],title=n['title'],issuer=n['issuer'],lots=lots(d['body']),files=d['files'],parsed=parsed,fingerprint=None if any(f.get('failed') for f in parsed) else fp)
            (root/'notice-evidence.json').write_text(json.dumps(out,ensure_ascii=False),'utf8')
        except requests.HTTPError as e:
            if e.response.status_code in (403,429):break
        except Exception as exc:print('::warning::notice',k,type(exc).__name__)
    (root/'notice-evidence.json').write_text(json.dumps(out,ensure_ascii=False),'utf8')
    print('official evidence',len(out),'queue',len(tasks), 'new',sum('fingerprint' in x for x in out.values()))
if __name__=='__main__':
    if sys.argv[1:2]==['--parse']:
        print(json.dumps(parse(sys.stdin.buffer.read(),sys.argv[2])))
    else:main()
