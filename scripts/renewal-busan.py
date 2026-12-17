"""Busan public project details. Never import association offices or contacts."""
from pathlib import Path
import requests,re,json,time,threading,sys
from bs4 import BeautifulSoup
from concurrent.futures import ThreadPoolExecutor
base='https://dynamice.busan.go.kr'
local=threading.local()
def fetch(path):
    if not hasattr(local,'session'): local.session=requests.Session()
    for retry in range(2):
        try:
            time.sleep(.35)
            r=local.session.get(base+path,timeout=15)
            if r.status_code==429: raise RuntimeError('rate limit')
            r.raise_for_status()
            return r
        except requests.RequestException:
            if retry: return None
            time.sleep(2)

def listing(task):
    no,page=task
    r=fetch(f'/view.do?no={no}&pageIndex={page}')
    if not r:return [],0
    s=BeautifulSoup(r.content,'html.parser')
    codes=re.findall(r"getPopupData\(this,\s*'(BARA_\d+)'\)",str(s))
    return [(k,no) for k in codes],max([1]+[int(n) for a in s.select('.board-paging a') for n in re.findall(r'linkPage\((\d+)',a.get('onclick',''))])
def detail(task):
    code,no=task
    r=fetch('/dnmc/portal/bnscrntst/getPopupData.do?busi_ara_id='+code)
    if not r:return None
    try:d=r.json()['busiareaVo']
    except (ValueError,KeyError):return None
    if not d or d.get('busiAraId',code)!=code:return None
    return dict(code=code,no=no,name=d.get('busiAraNm') or '',district=d.get('sigunGbnNm') or '',address=d.get('lctnBunji') or '',stage=d.get('busiProcStepName') or '')
if __name__=='__main__':
    path=Path('.tools/renewal-busan.json')
    path.parent.mkdir(exist_ok=True)
    with ThreadPoolExecutor(4) as pool:
        ids={};pages=[]
        for no,(data,n) in zip([273,274,424,275],pool.map(listing,[(i,1) for i in (273,274,424,275)])):
            print(no,len(data),n,flush=True)
            ids.update(data)
            pages.extend((no,i) for i in range(2,n+1))
        for data,n in pool.map(listing,pages):ids.update(data)
        print('public IDs',len(ids),flush=True)
        rows=json.loads(path.read_text('utf8')) if '--resume' in sys.argv and path.exists() else {}
        for i,row in enumerate(pool.map(detail,[(k,v) for k,v in ids.items() if k not in rows])):
            if row:rows[row['code']]=row
            if i%50==0:
                path.write_text(json.dumps(rows,ensure_ascii=False),'utf8')
                print(i,len(rows),flush=True)
        path.write_text(json.dumps(rows,ensure_ascii=False),'utf8')
        print('fetched',len(rows),'with address',sum(bool(r['address']) for r in rows.values()))
        if len(rows)<len(ids) or not rows:print('::warning::Incomplete Busan details, retaining previous rows')
