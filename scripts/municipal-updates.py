from pathlib import Path
from datetime import date,timedelta
import json,re,requests,time,sys
from bs4 import BeautifulSoup
root=Path('.tools')
path=root/'municipal-updates.json'
old=json.loads(path.read_text('utf8')) if path.exists() else {}
start=sys.argv[1] if len(sys.argv)>1 else (date.fromisoformat(old.get('through','2026-06-16'))-timedelta(days=7)).isoformat()
end=date.today().isoformat()
base='https://www.eum.go.kr/web/gs/gv/'
items=old.get('items',{})
for word in ['정비','재건축','재개발','모아타운','신속통합기획','연번부여','소규모주택','가로주택','번호부여','동의서','후보지']:
 prev=set()
 for page in range(1,1001):
  time.sleep(.45)
  r=requests.get(base+'gvGosiList.jsp',params=dict(zonenm=word.encode('cp949'),startdt=start,enddt=end,pageNo=page,listSize=50),timeout=25)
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
   items[pathpart]=dict(url=base+pathpart,date=day,number=no,title=a['title'],issuer=org)
  if len(links)<50:break
 else:raise ValueError('too many pages')
 print(word,len(prev),flush=True)
tmp=path.with_suffix('.tmp')
tmp.write_text(json.dumps(dict(through=end,items=items),ensure_ascii=False),'utf8')
tmp.replace(path)
print(end,len(items),len(set(d['issuer'] for d in items.values())))
