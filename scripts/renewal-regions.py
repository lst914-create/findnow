"""Official project inventories. Store only public project fields, never contacts."""
import csv,io,json,re,time,subprocess
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urljoin
import requests,openpyxl
from bs4 import BeautifulSoup

def get(url,**kw):
    r=requests.get(url,timeout=40,**kw)
    r.raise_for_status()
    return r

def soup(url,**kw):
    return BeautifulSoup(get(url,**kw).content,'html.parser')

def row(district,name,kind,address,stage,code='',date=''):
    return {k:' '.join(str(v or '').split()) for k,v in dict(district=district,name=name,type=kind,address=address,stage=stage,code=code,date=date).items()}

def seoul(service,oid):
    rows=[]
    for i in range(1,5001,1000):
        # Match the UPIS transport. Keep credentials out of arguments and error logs.
        result=subprocess.run(['node','-e',"""
        const key=encodeURIComponent(process.env.SEOUL_OPENAPI_KEY.trim());
        const url='http://openapi.seoul.go.kr:8088/'+key+'/json/'+process.argv[1];
        fetch(url,{headers:{accept:'application/json'},signal:AbortSignal.timeout(45000)})
          .then(async r=>{
            const body=await r.text();
            if(!r.ok||!body.trim().startsWith('{')){
              console.error('Seoul response',r.status,body.match(/(?:ERROR|INFO)-[0-9]+/)?.[0]||'non-JSON');
              process.exitCode=1;
            }else process.stdout.write(body);
          }).catch(()=>{process.exitCode=1});
        """,f'{service}/{i}/{i+999}/'],stdout=subprocess.PIPE,check=True,timeout=50)
        data=json.loads(result.stdout)[service]
        for n in data['row']:
            if service=='vnBsnsNmtn':
                rows.append(row(n['SITE_CODE_NM'],n['BSNS_NAME'],n['CLASSIFY_L_NM'],n['BSNS_ADDR'],n['PROPEL_CD_NM'],n['BASIC_INFO_SEQ'],str(n['PROPEL_DT'] or '')[:10]))
            else:
                rows.append(row(n['DISTRICT'],n['ZONE_NM'],n['BIZ_TYPE'],n['JIBUN_ADDR'],n['BIZ_STAGE'],n['CODE']))
        if len(rows)>=data['list_total_count']:break
    assert len(rows)==data['list_total_count']
    return f'https://data.seoul.go.kr/dataList/{oid}/A/1/datasetView.do',rows

def cleanup():
    url='https://cleanup.seoul.go.kr/cleanup/bsnssttus/lscrMainIndx.do'
    rows=[]
    for tr in soup(url,params=dict(cpage=1,pageSize=3000)).select('tbody tr'):
        cols=[t.get_text(' ',strip=True) for t in tr.select('td')]
        if len(cols)<6 or not cols[0].isdigit():continue
        match=re.search(r"mapOpenPopup\('([A-Za-z0-9]+)'",str(tr))
        rows.append(row(cols[1],cols[3],cols[2],cols[4],cols[5],match[1] if match else ''))
        if len(rows)==1:total=int(cols[0])
    assert len(rows)==total
    return url,rows

def gyeonggi():
    url='https://www.gg.go.kr/opendata/openDataBoard.do?boardIdx=wXB'
    tr=next(t for t in soup(url).select('tr[onclick]') if '정비사업 추진 현황' in t.get_text())
    idx=re.search(r"selectBoardContent\('(\d+)','5318'",tr['onclick'])[1]
    link='https://www.gg.go.kr/opendata/openDataContent.do?gg_content_idx='+idx+'&decodeIdx=5318'
    a=next(a for a in soup(link).select('a.filename') if '정비사업' in a.text and '촉진' not in a.text and '.xlsx' in a.text)
    assert a['href'].startswith('/cmmn/download.do?')
    book=openpyxl.load_workbook(io.BytesIO(get(urljoin(url,a['href'])).content),read_only=True,data_only=True)
    rows=[]
    for cells in book['일반정비구역'].values:
        i,city,stage,typ,name,addr=cells[:6]
        if str(i).isdigit() and city and name:
            rows.append(dict(row(city,name,typ,addr,stage),area=cells[6] if isinstance(cells[6],(float,int)) else None))
    return link,rows

def ggStreet():
    url='https://www.gg.go.kr/opendata/openDataBoard.do?boardIdx=NdB'
    tr=next(t for t in soup(url).select('tr[onclick]') if '가로주택정비사업' in t.get_text())
    idx=re.search(r"selectBoardContent\('(\d+)','5655'",tr['onclick'])[1]
    link='https://www.gg.go.kr/opendata/openDataContent.do?gg_content_idx='+idx+'&decodeIdx=5655'
    a=next(a for a in soup(link).select('a.filename') if '가로주택' in a.text and '.xlsx' in a.text)
    assert a['href'].startswith('/cmmn/download.do?')
    book=openpyxl.load_workbook(io.BytesIO(get(urljoin(url,a['href'])).content),read_only=True,data_only=True)
    rows=[]
    for cells in book['가로주택'].values:
        if not str(cells[0]).isdigit():continue
        assert cells[1] in ('경기','경기도') and cells[2] and (cells[5] or cells[3])
        name=cells[5] or str(cells[3])+' 가로주택정비'
        rows.append(row(cells[2],name,'가로주택정비',cells[3] or cells[4],cells[11]))
    return link,rows

def incheon():
    url='https://www.data.go.kr/data/15072776/fileData.do'
    pk=soup(url).select_one('#publicDataDetailPk')['value']
    assert re.fullmatch(r'uddi:[a-f0-9-]+',pk)
    d=requests.post('https://www.data.go.kr/tcs/dss/selectFileDataDownload.do',data=dict(publicDataDetailPk=pk,publicDataPk='15072776',atchFileId='',fileDetailSn=1,publicDataTyCode='PR0051'),timeout=35).json()
    raw=get('https://www.data.go.kr/cmm/cmm/fileDownload.do',params=dict(atchFileId=d['atchFileId'],fileDetailSn=d['fileDetailSn'])).content
    rows=[row(n['구청'],n['구역명'],n['사업유형'],n['위치'],n['추진단계']) for n in csv.DictReader(io.StringIO(raw.decode('cp949'))) if n.get('구역명')]
    return url,rows

sources={'seoulPlan':lambda:seoul('vnBsnsNmtn','OA-23112'),'seoulStats':lambda:seoul('TbSeoulRedevStatus','OA-22856'),'seoulCleanup':cleanup,'ggDistrict':gyeonggi,'icSmall':incheon}
sources['ggStreet']=ggStreet
def collect(name):
    for retry in range(2):
        try:
            link,rows=sources[name]()
            assert rows
            print(name,len(rows),flush=True)
            return name,dict(link=link,rows=rows)
        except Exception as e:
            print('::warning::',name,type(e).__name__,flush=True)
            time.sleep(2)
    return name,None
if __name__=='__main__':
    with ThreadPoolExecutor(3) as pool:
        data=dict(pool.map(collect,sources))
    Path('.tools').mkdir(exist_ok=True)
    Path('.tools/renewal-regions.json').write_text(json.dumps(data,ensure_ascii=False),'utf8')
