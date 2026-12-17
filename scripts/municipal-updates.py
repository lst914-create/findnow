from pathlib import Path
from datetime import date,timedelta
import json,re,requests,time,sys
from bs4 import BeautifulSoup
root=Path('.tools')
path=root/'municipal-updates.json'
old=json.loads(path.read_text('utf8')) if path.exists() else {}
start=sys.argv[1] if len(sys.argv)>1 else (date.fromisoformat(old.get('through','2026-06-16'))-timedelta(days=7)).isoformat()
from datetime import datetime,timezone
end=datetime.now(timezone(timedelta(hours=9))).date().isoformat()
base='https://www.eum.go.kr/web/gs/gv/'
session=requests.Session()
session.mount('https://',requests.adapters.HTTPAdapter(max_retries=requests.adapters.Retry(total=2,connect=2,read=1,backoff_factor=2,respect_retry_after_header=False)))
items=old.get('items',{})
failed=[]
for word in ['정비','재건축','재개발','모아타운','신속통합기획','연번부여','소규모주택','가로주택','번호부여','동의서','후보지']:
 try:
  prev=set()
  for page in range(1,1001):
   time.sleep(.45)
   r=session.get(base+'gvGosiList.jsp',params=dict(zonenm=word.encode('cp949'),startdt=start,enddt=end,pageNo=page,listSize=50),timeout=25)
   r.raise_for_status()
   s=BeautifulSoup(r.content,'html.parser')
   if not s.select_one('#listSize'):raise ValueError('invalid list')
   links=s.select('td a[href*="gvGosiDet.jsp?seq="]')
   if links and all(a['href'].split('&')[0] in prev for a in links):raise ValueError('repeated page')
   for a in links:
    pathpart=a['href'].split('&')[0]
    prev.add(pathpart)
    day,no,_,org=[t.get_text(strip=True) for t in a.find_parent('tr').select('td')]
    assert start<=day<=end and re.fullmatch(r'gvGosiDet.jsp\?seq=\d+',pathpart)
    row=dict(url=base+pathpart,date=day,number=no,title=a['title'],issuer=org)
    if any(items.get(pathpart,{}).get(k)!=v for k,v in row.items()):items[pathpart]=row
   if len(links)<50:break
  else:raise ValueError('too many pages')
  print(word,len(prev),flush=True)
 except (requests.RequestException,ValueError,AssertionError,KeyError) as err:
  failed.append(word)
  print('::warning::EUM incomplete',word,page,type(err).__name__,flush=True)
  if isinstance(err,requests.RequestException) and (err.response is None or err.response.status_code==429):
   break
if failed and not old.get('through'):
 raise RuntimeError('Incomplete initial EUM baseline')
through=old['through'] if failed else end
pending=[n for n in items.values() if 'attachments' not in n]
for n in sorted(pending,key=lambda n:n['date'],reverse=True)[:0 if failed else 30]:
 if not re.fullmatch(re.escape(base)+r'gvGosiDet.jsp\?seq=\d+',n['url']):continue
 time.sleep(.55)
 try:
  r=requests.get(n['url'],timeout=12)
  if r.status_code==429:break
  r.raise_for_status()
  detail=BeautifulSoup(r.content.decode('cp949',errors='replace'),'html.parser')
  names=[a.get_text(' ',strip=True) for a in detail.select('a[href*="FileDownload.do"]')]
  if names or '첨부파일' in detail.get_text():n['attachments']=names
 except requests.RequestException:
  print('::warning::Attachment lookup failed',n['url'])
  break
tmp=path.with_suffix('.tmp')
tmp.write_text(json.dumps(dict(through=through,items=items,incomplete=failed),ensure_ascii=False),'utf8')
tmp.replace(path)
print(through,len(items),len(set(d['issuer'] for d in items.values())))
