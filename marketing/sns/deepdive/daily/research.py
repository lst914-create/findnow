"""단지 하나의 조사 자료를 모읍니다. 카드 문구는 이 자료를 읽고 사람이(또는 Claude가) 씁니다.

    python -I daily/research.py <공고 id>

결과: work/<id>/
  notice.pdf, notice.txt   청약홈 입주자모집공고 원문과 추출 텍스트
  research.json            공고 요약(API), 주택형별 분양가, 좌표, 주변 실거래 비교 후보, 입지(역·학교·공원)

공고문 PDF는 외부에서 받은 파일이라 텍스트로만 읽고 실행하지 않습니다.
"""
import datetime as dt, json, math, pathlib, re, sys, urllib.parse, urllib.request

sys.stdout.reconfigure(encoding='utf-8', errors='replace')
HERE = pathlib.Path(__file__).resolve().parent.parent
ROOT = HERE.parents[2]  # chajwo/
SITE = 'https://findnow.co.kr'
UA = {'User-Agent': 'Mozilla/5.0 (findnow-sns-bot)'}


def get(url, raw=False):
    r = urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=90)
    return r.read() if raw else json.load(r)


def hav(a, b, c, d):
    p = math.radians
    return 2 * 6371000 * math.asin(math.sqrt(math.sin(p(c - a) / 2) ** 2 + math.cos(p(a)) * math.cos(p(c)) * math.sin(p(d - b) / 2) ** 2))


def notice_pdf(n, outdir):
    html = get(n['pblancUrl'], raw=True).decode('utf-8', 'replace')
    links = re.findall(r'https://static\.applyhome\.co\.kr/ai/aia/getAtchmnfl\.do[^"\']+', html)
    if not links:
        return None
    pdf = outdir / 'notice.pdf'
    pdf.write_bytes(get(links[0].replace('&amp;', '&'), raw=True))
    try:
        from pypdf import PdfReader
        r = PdfReader(str(pdf))
        txt = ''.join(f'\n=====P{i + 1}\n' + (pg.extract_text() or '') for i, pg in enumerate(r.pages))
    except Exception as e:  # 스캔본 등
        txt = f'(텍스트 추출 실패: {e})'
    (outdir / 'notice.txt').write_text(txt, encoding='utf-8')
    return links[0]


def trades(apt_id, lo, hi, since):
    try:
        d = get(f'{SITE}/api/transactions?aptId={apt_id}')
    except Exception:
        return []
    rows = []
    for t in d.get('trades', []):
        if t.get('isCanceled'):
            continue
        a = float(t['excluUseAr'])
        if not lo <= a <= hi:
            continue
        date = f"{t['dealYear']}-{int(t['dealMonth']):02d}-{int(t['dealDay']):02d}"
        if date >= since:
            rows.append({'date': date, 'area': a, 'floor': t['floor'], 'price': t['dealAmount']})
    return sorted(rows, key=lambda r: r['date'], reverse=True)


def main():
    nid = sys.argv[1]
    out = HERE / 'work' / nid
    out.mkdir(parents=True, exist_ok=True)
    n = get(f'{SITE}/api/subscriptions/{nid}')['data']
    print('공고:', n['name'], n['address'])
    try:
        link = notice_pdf(n, out)
    except Exception as e:  # 해외 서버에서 청약홈이 막히는 경우 등
        link = None
        print('공고문 받기 실패:', e)
    print('공고문:', 'OK' if link else '링크 없음 (청약홈에서 직접 확인)')

    g = get(f"{SITE}/api/geocode?query=" + urllib.parse.quote(n['address'].split('(')[0].replace('번지 일원', '').strip()))
    lat, lng = g.get('lat'), g.get('lng')
    print('좌표:', lat, lng, g.get('placeName'))

    areas = sorted({round(m['exclusiveAreaSqm']) for m in n.get('models') or []})
    main_area = 84 if any(80 <= a <= 86 for a in areas) else (areas[0] if areas else 84)
    lo, hi = main_area - 2, main_area + 2
    since = (dt.date.today() - dt.timedelta(days=365)).isoformat()
    master = json.loads((ROOT / 'src/lib/apartments-master.json').read_text(encoding='utf-8'))
    near = sorted((a for a in master if a.get('lat')), key=lambda a: hav(lat, lng, a['lat'], a['lng']))[:60]
    comps = []
    for a in near:
        dist = hav(lat, lng, a['lat'], a['lng'])
        if dist > 3000 or (a.get('built_year') or 0) < dt.date.today().year - 15:
            continue
        rows = trades(a['id'], lo, hi, since)
        if not rows:
            continue
        top = max(rows, key=lambda r: r['price'])
        comps.append({'name': a['name'], 'id': a['id'], 'built': a.get('built_year'), 'households': a.get('household_count'),
                      'dist_m': round(dist), 'lat': a['lat'], 'lng': a['lng'], 'n12': len(rows), 'top12': top, 'latest': rows[:3]})
        if len(comps) >= 8:
            break
    print(f'비교 후보 {len(comps)}곳 (전용 {lo}~{hi}㎡, 최근 1년)')

    infra = get(f'{SITE}/api/infra-summary?lat={lat}&lng={lng}')
    pick = lambda xs, k=4: [(x['name'], x.get('distanceMeters')) for x in (xs or [])[:k]]
    stations = []
    for name, dist in pick(infra.get('subways'), 3):
        s = get(f"{SITE}/api/geocode?query=" + urllib.parse.quote(name))
        stations.append({'name': name, 'dist_m': dist, 'lat': s.get('lat'), 'lng': s.get('lng')})

    res = {'notice': {k: v for k, v in n.items() if k not in ('statusBadgeColor',)}, 'noticePdf': link, 'site': [lat, lng],
           'mainArea': main_area, 'comps': comps, 'stations': stations, 'schools': pick(infra.get('schools')),
           'parks': pick(infra.get('parks'), 3), 'infraSummary': infra.get('summary')}
    (out / 'research.json').write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding='utf-8')
    print('완료:', out / 'research.json')


if __name__ == '__main__':
    main()
