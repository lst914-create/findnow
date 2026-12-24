"""오늘 분석할 단지 후보를 고릅니다.

    python daily/pick.py            # 후보 목록 출력 (1순위가 맨 위)
    python daily/pick.py --json     # 기계가 읽을 JSON

기준
- 무순위(줍줍) 공고 중 접수 시작일이 내일 ~ 10일 뒤 (게시한 뒤에도 넣을 시간이 있어야 함)
- 이미 만든 단지(history.json)는 제외
- 세대수가 많을수록, 접수가 가까울수록 우선
- 무순위 후보가 없으면 일반 분양(APT) 접수 예정 공고를 후보로 냅니다
"""
import datetime as dt, json, pathlib, sys, urllib.request

sys.stdout.reconfigure(encoding='utf-8')
HERE = pathlib.Path(__file__).resolve().parent.parent
API = 'https://findnow.co.kr/api/subscriptions'


def get(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'findnow-sns-bot'})
    return json.load(urllib.request.urlopen(req, timeout=60))


def done_ids():
    """이미 게시했거나 예약 큐(daily/queue.json)에 올라가 있는 공고 id.
    만들기만 하고 못 올린 단지(시험 실행, 토큰 오류 등)는 다시 후보가 됩니다."""
    p = HERE / 'history.json'
    hist = json.loads(p.read_text(encoding='utf-8')) if p.exists() else []
    ids = {h['id'] for h in hist if h.get('uploaded')}
    q = HERE / 'daily' / 'queue.json'
    for item in (json.loads(q.read_text(encoding='utf-8')) if q.exists() else []):
        try:
            ids.add(json.loads((HERE / item['post']).read_text(encoding='utf-8')).get('id', ''))
        except FileNotFoundError:
            pass
    return ids


def score(n, today):
    start = dt.date.fromisoformat(n['receptStartDate'])
    days = (start - today).days
    return (n.get('totalUnits') or 0) * 1.0 - days * 3


def main():
    today = dt.date.today()
    skip = done_ids()
    out = []
    for kind, url in [('무순위', API + '?status=remndr'), ('일반분양', API)]:
        notices = get(url).get('notices') or []
        for n in notices:
            if n['id'] in skip or not n.get('receptStartDate'):
                continue
            if kind == '일반분양' and n.get('type') in ('무순위',):
                continue
            if kind == '일반분양' and 'APT' not in (n.get('type') or '') and n.get('detailType', '').find('민영') < 0 and n.get('detailType', '').find('국민') < 0:
                continue
            start = dt.date.fromisoformat(n['receptStartDate'])
            if not (1 <= (start - today).days <= 10):
                continue
            out.append({'kind': kind, 'score': round(score(n, today), 1), **{k: n.get(k) for k in (
                'id', 'name', 'region', 'address', 'type', 'detailType', 'totalUnits', 'receptStartDate',
                'receptEndDate', 'winnerAnnounceDate', 'contractStartDate', 'moveInMonth', 'developer', 'pblancUrl')}})
        if out:
            break
    out.sort(key=lambda x: -x['score'])
    if '--json' in sys.argv:
        print(json.dumps(out, ensure_ascii=False, indent=1))
        return
    if not out:
        print('후보 없음: 10일 안에 접수하는 공고가 없습니다.')
    for i, c in enumerate(out[:10], 1):
        print(f"{i}. [{c['kind']}] {c['name']} ({c['region']}) {c['totalUnits']}세대 · 접수 {c['receptStartDate']} · id {c['id']}")


if __name__ == '__main__':
    main()
