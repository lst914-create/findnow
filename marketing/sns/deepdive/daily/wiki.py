"""부동산 이야기 자료 모으기: 한국어 위키백과 본문 + 자유 이용 가능한 사진.

    python -I daily/wiki.py "여의도 시범아파트"
결과: work/story/<제목>.json  {title, url, extract, photos:[{url, w, h, license, artist, desc}]}
사진은 퍼블릭 도메인 · CC BY · CC BY-SA · CC0 · 공공누리 제1유형만 남깁니다 (출처 표기 필요).
"""
import json, pathlib, re, sys, time, urllib.parse, urllib.request

sys.stdout.reconfigure(encoding='utf-8')
HERE = pathlib.Path(__file__).resolve().parent.parent
UA = {'User-Agent': 'findnow-sns-story/1.0 (https://findnow.co.kr)'}
OK = re.compile(r'^(public domain|pd|cc0|cc by(-sa)?( \d\.\d)?|kogl type 1)', re.I)


def api(params, host='ko.wikipedia.org'):
    u = f'https://{host}/w/api.php?' + urllib.parse.urlencode({**params, 'format': 'json'})
    for i in range(4):
        try:
            return json.load(urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=30))
        except urllib.error.HTTPError as e:
            if e.code != 429: raise
            time.sleep(5 * (i + 1))
    raise SystemExit('위키백과가 요청을 막았습니다 (429). 잠시 뒤 다시 시도하세요.')


def strip(h):
    return re.sub(r'<[^>]+>', '', h or '').strip()


def main():
    title = ' '.join(a for a in sys.argv[1:] if not a.startswith('--'))
    if not title: raise SystemExit(__doc__)
    d = api({'action': 'query', 'prop': 'extracts|images|info', 'explaintext': 1, 'redirects': 1,
             'inprop': 'url', 'imlimit': 50, 'titles': title})
    p = next(iter(d['query']['pages'].values()))
    if 'missing' in p: raise SystemExit(f'위키백과에 "{title}" 문서가 없습니다.')
    files = [i['title'] for i in p.get('images', []) if re.search(r'\.(jpe?g|png)$', i['title'], re.I)]
    photos = []
    for f in files[:20]:
        time.sleep(.3)
        ii = next(iter(api({'action': 'query', 'prop': 'imageinfo', 'iiprop': 'url|size|extmetadata',
                            'iiurlwidth': 1600, 'titles': f})['query']['pages'].values())).get('imageinfo', [{}])[0]
        m = ii.get('extmetadata', {})
        lic = strip(m.get('LicenseShortName', {}).get('value'))
        if not ii.get('url') or not OK.match(lic): continue
        photos.append({'url': ii.get('thumburl') or ii['url'], 'w': ii.get('width'), 'h': ii.get('height'), 'license': lic,
                       'artist': strip(m.get('Artist', {}).get('value'))[:80],
                       'desc': strip(m.get('ImageDescription', {}).get('value'))[:160]})
    out = {'title': p['title'], 'url': p.get('fullurl'), 'extract': p.get('extract', ''), 'photos': photos}
    f = HERE / 'work' / 'story' / f"{p['title']}.json"
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding='utf-8')
    print(f"{p['title']}: 본문 {len(out['extract'])}자, 쓸 수 있는 사진 {len(photos)}장 → {f.relative_to(HERE)}")


if __name__ == '__main__':
    main()
