"""Daily official boards, planning maps and monthly public directory check."""
from pathlib import Path
from urllib.parse import urljoin
import datetime as dt, json, re, sys, time
from concurrent.futures import ThreadPoolExecutor
import requests
from bs4 import BeautifulSoup

root=Path('.tools')
root.mkdir(exist_ok=True)
def save(name,data):
    (root/(name+'.json')).write_text(json.dumps(data,ensure_ascii=False),'utf8')
def page(url,**params):
    r=requests.get(url,params=params,timeout=25)
    r.raise_for_status()
    return BeautifulSoup(r.content,'html.parser')
def gwanak():
    base='https://www.gwanak.go.kr/site/gwanak/ex/bbsNew/'
    rows={}
    for i in range(1,31):
        tags=page(base+'List.do',typeCode=1,pageIndex=i).select('tr a[onclick*="doBbsFView"]')
        if not tags:raise ValueError('Gwanak list changed')
        dates=[]
        for tag in tags:
            title=tag.get_text(strip=True)
            day=dt.datetime.strptime(tag.find_parent('tr').select('td.wdate')[-1].get_text(strip=True),'%Y%m%d').date()
            dates.append(day)
            if not re.search('정비구역|정비사업|재개발|재건축|모아타운|번호부여|번호 부여|신속통합|가로주택',title):continue
            code=re.search(r"'(\d+)'",tag['onclick'])[1]
            rows[code]=dict(id='gwanak:'+code,issuer='서울특별시 관악구',title=title,date=str(day),url=base+'View.do?not_ancmt_mgt_no='+code+'&typeCode=1')
        if min(dates)<dt.date.today()-dt.timedelta(days=7):break
        time.sleep(.5)
    return list(rows.values())
def seocho():
    base='https://www.seocho.go.kr/site/seocho/ex/bbs/'
    rows={}
    for board in [467,57]:
        for i in range(1,9):
            tags=page(base+'List.do',cbIdx=board,pageIndex=i).select('td.title a[href*="bcIdx="]')
            if not tags:
                if i==1:raise ValueError('Seocho board changed')
                break
            days=[]
            for a in tags:
                title=' '.join(a.stripped_strings)
                date=re.search(r'\d{4}\.\d\d\.\d\d',a.find_parent('tr').get_text(' ',strip=True))
                if not date:continue
                days.append(dt.date.fromisoformat(date[0].replace('.','-')))
                if not re.search(r'정비구역|정비사업|재개발|재건축|모아타운|모아통합|번호\s*부여|신속통합|가로주택',title):continue
                code=re.search(r'bcIdx=(\d+)',a['href'])[1]
                rows[code]=dict(id='seocho:'+code,issuer='서울특별시 서초구',title=title,date=str(days[-1]),url=base+f'View.do?cbIdx={board}&bcIdx={code}')
            if not days:raise ValueError('Seocho dates missing')
            if min(days)<dt.date.today()-dt.timedelta(days=14):break
            time.sleep(.6)
    return list(rows.values())
def busan(host,district):
    url=f'https://eminwon.{host}.go.kr/emwp/gov/mogaha/ntis/web/ofr/action/OfrAction.do'
    base=dict(jndinm='OfrNotAncmtEJB',context='NTIS',homepage_pbs_yn='Y',subCheck='Y')
    params=dict(base,method='selectListOfrNotAncmt',methodnm='selectListOfrNotAncmtHomepage',pageIndex=1,ofr_pageSize=50,not_ancmt_se_code='01',countYn='Y')
    r=requests.post(url,data=params,timeout=45)
    r.raise_for_status()
    rows=[]
    seen=0
    for tr in BeautifulSoup(r.content,'html.parser').select('tr'):
        a=tr.select_one('a[onclick*="searchDetail"]')
        if not a:continue
        fields=[td.get_text(' ',strip=True) for td in tr.find_all('td',recursive=False)]
        date=next((v for v in fields if re.fullmatch(r'\d{4}-\d\d-\d\d',v)),None)
        if not date:continue
        seen+=1
        title=next((v for v in fields if re.search('정비구역|정비사업|재개발|재건축|가로주택|소규모주택|자율주택',v)),None)
        if not title:continue
        code=re.search(r"searchDetail\('(\d+)'",a['onclick'])[1]
        link=requests.Request('GET',url,params=dict(base,method='selectOfrNotAncmt',methodnm='selectOfrNotAncmtRegst',not_ancmt_mgt_no=code)).prepare().url
        rows.append(dict(id=host+':'+code,issuer='부산광역시 '+district,title=title,date=date,url=link))
    if not seen:raise ValueError('No dated notices')
    for row in rows[:10]:
        if dt.date.fromisoformat(row['date'])<dt.date.today()-dt.timedelta(days=14):continue
        time.sleep(.6)
        try:
            detail=page(row['url'])
        except requests.RequestException:
            print('::warning::Notice detail unavailable',row['id'])
            break
        text=' '.join(detail.get_text(' ',strip=True).split())
        if ''.join(row['title'].split()) not in ''.join(text.split()):continue
        files=[th.find_next_sibling('td') for th in detail.select('th') if '첨부파일' in th.get_text(strip=True)]
        row['attachments']=[s for td in files if td for s in td.stripped_strings if re.search(r'\.(?:pdf|hwpx?|zip|docx?)',s,re.I)]
        numbers=set(re.findall(re.escape(district)+r'\s+([가-힣]+동(?:\d가)?)\s+(산?\d+(?:-\d+)?)번지',text))
        if len(numbers)==1:row['parcel']=' '.join(numbers.pop())
    return rows
def dongnae():return busan('dongnae','동래구')
def busanjin():return busan('busanjin','부산진구')
def yeonje():return busan('yeonje','연제구')
def cleanup():
    url='https://cleanup.seoul.go.kr/cleanup/bbs/lscr.do'
    rows=[]
    for a in page(url,bbsClCode=1000).select('a[href*="nttSn="]:has(h3.b-tit)'):
        code=re.search(r'nttSn=(\d+)',a['href'])[1]
        date=re.search(r'등록일\s*:\s*([\d-]+)',a.get_text(' ',strip=True))[1]
        rows.append(dict(id='cleanup:'+code,issuer='서울특별시',title=a.h3.get_text(strip=True),date=date,url=urljoin(url,a['href'])))
    assert rows
    return rows
def plans():
    s=page('https://data.seoul.go.kr/dataList/OA-22712/F/1/datasetView.do')
    versions=[(m[1],re.search(r"(\d+)",t['onclick'])[1]) for t in s.select('span[onclick*="downloadFile"][title]') if (m:=re.search(r'UQ120.*_(\d{6})\.zip',t['title']))]
    edition,seq=max(versions)
    previous=json.loads((root/'previous-plan.json').read_text('utf8'))
    if edition<previous['edition']:raise ValueError('stale edition')
    if edition==previous['edition']:return edition
    r=requests.post('https://datafile.seoul.go.kr/bigfile/iot/inf/nio_download.do?&useCache=false',data=dict(infId='OA-22712',seq=seq,infSeq=1),timeout=60)
    r.raise_for_status()
    assert r.content.startswith(b'PK')
    (root/'plan.zip').write_bytes(r.content)
    import subprocess
    subprocess.run([sys.executable,'scripts/official-plan-export.py'],check=True)
    save('next-edition',edition)
    return edition
def directory():
    url='https://jaegebal.com/regions'
    rows=[]
    for a in page(url).select('a[href^="/regions/"]'):
        m=re.fullmatch(r'(.+?)\s*(\d+)개\s*구역',a.get_text(' ',strip=True))
        if not m or not re.fullmatch(r'/regions/\d+',a['href']):continue
        link=urljoin(url,a['href'])
        names=[x.get_text(strip=True) for x in page(link).select('li a[href]') if x.get_text(strip=True)]
        if abs(len(names)-int(m[2]))>2:raise ValueError('directory mismatch')
        rows.append(dict(url=link,d=m[1],n=int(m[2]),names=names))
        time.sleep(.6)
    assert len(rows)>=85
    save('directory-new',rows)
    return len(rows)
def collect(source):
    try:
        data=source()
        if isinstance(data,list):save('daily-'+source.__name__,data)
        return source.__name__,dict(ok=True,result=len(data) if isinstance(data,list) else data)
    except Exception as e:
        return source.__name__,dict(ok=False,error=str(e)[:160])
sources=[gwanak,seocho,cleanup,plans,dongnae,busanjin,yeonje]
if '--monthly' in sys.argv:sources.append(directory)
with ThreadPoolExecutor(3) as pool:
    status=dict(pool.map(collect,sources))
save('daily-checks',status)
print(status)
