"""검토가 끝난 카드뉴스를 인스타그램에 캐러셀로 올립니다.

    python marketing/sns/deepdive/upload_ig.py --check                 # 토큰·계정 확인만
    python marketing/sns/deepdive/upload_ig.py posts/dongtan6.json --dry-run   # R2 업로드·링크 확인까지만
    python marketing/sns/deepdive/upload_ig.py posts/dongtan6.json             # 실제 게시
    python marketing/sns/deepdive/upload_ig.py posts/dongtan6.json --reel      # shorts.mp4 를 릴스로 게시

필요한 값 (chajwo/.env.local, 직접 입력):
    IG_USER_ID=...        인스타 비즈니스/크리에이터 계정 ID
    IG_ACCESS_TOKEN=...   장기 액세스 토큰 (instagram_business_content_publish 권한)
    R2_ACCOUNT_ID / R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY / R2_BUCKET_NAME  (이미 있음)

동작
1. out/deepdive-<slug>/cards/*.png 를 JPEG로 바꿔 R2 sns/<slug>/ 에 올림 (인스타는 JPEG만 받음)
2. 1시간짜리 서명 링크를 만들어 인스타 API에 넘김 (버킷을 공개로 바꾸지 않음)
3. 캐러셀(최대 10장) + caption.txt 로 게시하고 history.json 에 게시 링크를 기록
토큰 값은 화면에 출력하지 않습니다.
"""
import re, datetime as dt, hashlib, hmac, io, json, pathlib, sys, time, urllib.error, urllib.parse, urllib.request

sys.stdout.reconfigure(encoding='utf-8')
HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parents[2]
OUT = HERE.parent / 'out'


def env():
    vals = {}
    for name in ('.env.local', '.env'):
        p = ROOT / name
        if p.exists():
            for line in p.read_text(encoding='utf-8').splitlines():
                if '=' in line and not line.lstrip().startswith('#'):
                    k, v = line.split('=', 1)
                    vals.setdefault(k.strip(), v.strip().strip('"').strip("'"))
    import os
    vals.update({k: v for k, v in os.environ.items() if k.startswith(('IG_', 'R2_', 'AZURE_'))})
    return vals


# ---------- R2 (S3 SigV4) ----------
def _sign(key, msg):
    return hmac.new(key, msg.encode(), hashlib.sha256).digest()


def _q(s):
    return urllib.parse.quote(s, safe='-_.~')


class R2:
    def __init__(self, e):
        self.acc, self.ak, self.sk, self.bucket = e['R2_ACCOUNT_ID'], e['R2_ACCESS_KEY_ID'], e['R2_SECRET_ACCESS_KEY'], e['R2_BUCKET_NAME']
        self.host = f'{self.acc}.r2.cloudflarestorage.com'

    def _key(self, date):
        k = _sign(('AWS4' + self.sk).encode(), date)
        for part in ('auto', 's3', 'aws4_request'):
            k = _sign(k, part)
        return k

    def _uri(self, key):
        return '/' + _q(self.bucket) + '/' + '/'.join(_q(p) for p in key.split('/'))

    def put(self, key, body, ctype='image/jpeg'):
        now = dt.datetime.now(dt.timezone.utc)
        amz, date = now.strftime('%Y%m%dT%H%M%SZ'), now.strftime('%Y%m%d')
        ph = hashlib.sha256(body).hexdigest()
        headers = {'content-type': ctype, 'host': self.host, 'x-amz-content-sha256': ph, 'x-amz-date': amz}
        sh = ';'.join(sorted(headers))
        creq = '\n'.join(['PUT', self._uri(key), '', ''.join(f'{k}:{headers[k]}\n' for k in sorted(headers)), sh, ph])
        scope = f'{date}/auto/s3/aws4_request'
        sts = '\n'.join(['AWS4-HMAC-SHA256', amz, scope, hashlib.sha256(creq.encode()).hexdigest()])
        sig = hmac.new(self._key(date), sts.encode(), hashlib.sha256).hexdigest()
        h = {k: v for k, v in headers.items() if k != 'host'}
        h['Authorization'] = f'AWS4-HMAC-SHA256 Credential={self.ak}/{scope}, SignedHeaders={sh}, Signature={sig}'
        req = urllib.request.Request(f'https://{self.host}{self._uri(key)}', data=body, method='PUT', headers=h)
        urllib.request.urlopen(req, timeout=120).read()

    def presign(self, key, expires=3600):
        now = dt.datetime.now(dt.timezone.utc)
        amz, date = now.strftime('%Y%m%dT%H%M%SZ'), now.strftime('%Y%m%d')
        scope = f'{date}/auto/s3/aws4_request'
        qs = {'X-Amz-Algorithm': 'AWS4-HMAC-SHA256', 'X-Amz-Credential': f'{self.ak}/{scope}', 'X-Amz-Date': amz,
              'X-Amz-Expires': str(expires), 'X-Amz-SignedHeaders': 'host'}
        cq = '&'.join(f'{_q(k)}={_q(v)}' for k, v in sorted(qs.items()))
        creq = '\n'.join(['GET', self._uri(key), cq, f'host:{self.host}\n', 'host', 'UNSIGNED-PAYLOAD'])
        sts = '\n'.join(['AWS4-HMAC-SHA256', amz, scope, hashlib.sha256(creq.encode()).hexdigest()])
        sig = hmac.new(self._key(date), sts.encode(), hashlib.sha256).hexdigest()
        return f'https://{self.host}{self._uri(key)}?{cq}&X-Amz-Signature={sig}'


# ---------- Instagram ----------
class IG:
    def __init__(self, e):
        self.uid, self.tok = e.get('IG_USER_ID', ''), e.get('IG_ACCESS_TOKEN', '')
        if not self.uid or not self.tok:
            raise SystemExit('IG_USER_ID / IG_ACCESS_TOKEN 이 .env.local 에 없습니다. README의 "인스타 업로드 설정"을 따라 직접 넣어 주세요.')
        host = 'graph.facebook.com' if self.tok.startswith('EAA') else 'graph.instagram.com'
        self.base = f'https://{host}/v23.0'

    def call(self, method, path, **params):
        params['access_token'] = self.tok
        data = urllib.parse.urlencode(params).encode()
        url = f'{self.base}/{path}'
        req = urllib.request.Request(url if method == 'POST' else url + '?' + data.decode(), data=data if method == 'POST' else None, method=method)
        try:
            return json.load(urllib.request.urlopen(req, timeout=120))
        except urllib.error.HTTPError as e:
            body = e.read().decode('utf-8', 'replace').replace(self.tok, '***')
            raise SystemExit(f'인스타 API 오류 ({e.code}) {path}: {body}')

    def wait(self, cid, label, tries=40):
        for _ in range(tries):
            st = self.call('GET', cid, fields='status_code').get('status_code')
            if st == 'FINISHED':
                return
            if st in ('ERROR', 'EXPIRED'):
                raise SystemExit(f'{label} 처리 실패: {st}')
            time.sleep(3)
        raise SystemExit(f'{label} 처리 시간 초과')


def to_jpeg(png):
    from PIL import Image
    b = io.BytesIO()
    Image.open(png).convert('RGB').save(b, 'JPEG', quality=93, optimize=True)
    return b.getvalue()


def on_instagram(ig, caption, video):
    """최근 게시물에 같은 캡션이 이미 있으면 그 링크 (기록 저장이 실패해 다시 올리는 사고 방지)."""
    key = re.sub(r'\s+', ' ', caption)[:150]
    for m in ig.call('GET', f'{ig.uid}/media', fields='caption,media_type,permalink', limit=15).get('data', []):
        if (m.get('media_type') == 'VIDEO') == video and re.sub(r'\s+', ' ', m.get('caption') or '')[:150] == key:
            return m.get('permalink')
    return None


def reel(e, post, d, caption, hist, hist_p, rec):
    """릴스: 팔로워가 없어도 추천 탭(비팔로워)에 노출되는 형식. 캐러셀과 같은 캡션을 씁니다."""
    mp4 = d / 'shorts.mp4'
    if not mp4.exists():
        raise SystemExit(f'{mp4} 가 없습니다. build.py 를 --no-video 없이 돌려 주세요.')
    if rec and rec.get('reel') and '--force' not in sys.argv:
        raise SystemExit(f"릴스도 이미 게시했습니다: {rec['reel'].get('permalink')}")
    if '--force' not in sys.argv and '--dry-run' not in sys.argv:
        dup = on_instagram(IG(e), caption, video=True)
        if dup:
            raise SystemExit(f'릴스도 이미 게시했습니다 (인스타에 같은 글이 있음): {dup}')
    r2 = R2(e)
    key = f"sns/{post['slug']}/shorts.mp4"
    r2.put(key, mp4.read_bytes(), 'video/mp4')
    url = r2.presign(key)
    print(f'R2 영상 업로드 완료 ({mp4.stat().st_size // 1024 // 1024}MB)')
    if '--dry-run' in sys.argv:
        print('dry-run: 인스타에는 올리지 않았습니다.'); return
    ig = IG(e)
    cid = ig.call('POST', f'{ig.uid}/media', media_type='REELS', video_url=url, caption=caption, share_to_feed='true')['id']
    ig.wait(cid, '릴스 영상', tries=100)  # 영상 처리는 1~5분
    media = ig.call('POST', f'{ig.uid}/media_publish', creation_id=cid)['id']
    link = ig.call('GET', media, fields='permalink').get('permalink')
    print('릴스 게시 완료:', link)
    if not rec:
        rec = {'id': post.get('id', ''), 'slug': post['slug'], 'name': post['name']}
        hist.append(rec)
    rec['reel'] = {'mediaId': media, 'permalink': link, 'uploadedAt': dt.datetime.now().isoformat(timespec='minutes')}
    if post.get('format') == 'story':  # 릴스만 올리는 부동산 이야기
        rec.update(uploaded=True, uploadedAt=rec['reel']['uploadedAt'], mediaId=media, permalink=link, format='story',
                   topic=post.get('topic', post['name']))
    hist_p.write_text(json.dumps(hist, ensure_ascii=False, indent=1), encoding='utf-8')


def main():
    e = env()
    if '--check' in sys.argv:
        ig = IG(e)
        me = ig.call('GET', ig.uid, fields='username,account_type,media_count')
        print('연결된 계정:', me.get('username'), me.get('account_type', ''), '게시물', me.get('media_count'))
        lim = ig.call('GET', f'{ig.uid}/content_publishing_limit', fields='quota_usage,config')
        print('오늘 API 게시 사용량:', json.dumps(lim.get('data', lim), ensure_ascii=False))
        return
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    if not args:
        raise SystemExit(__doc__)
    post_path = HERE / args[0]
    post = json.loads(post_path.read_text(encoding='utf-8'))
    d = OUT / f"deepdive-{post['slug']}"
    cards = sorted((d / 'cards').glob('*.png'))
    if '--reel' not in sys.argv and not 1 <= len(cards) <= 10:
        raise SystemExit(f'카드가 {len(cards)}장입니다. 인스타는 1장(사진) 또는 2~10장(캐러셀)만 됩니다.')
    caption = (d / 'caption.txt').read_text(encoding='utf-8').strip()
    if (d / 'narration.m4a').exists():  # 공개 음성 모델 라이선스: AI 음성임을 밝힘
        import narrate
        if 'AI 음성' not in caption:
            caption += '\n\n' + narrate.AI_NOTE
    if len(caption) > 2200 or caption.count('#') > 30:
        raise SystemExit(f'캡션이 인스타 제한을 넘습니다 (글자 {len(caption)}/2200, 해시태그 {caption.count("#")}/30).')
    hist_p = HERE / 'history.json'
    hist = json.loads(hist_p.read_text(encoding='utf-8')) if hist_p.exists() else []
    rec = next((h for h in hist if h['slug'] == post['slug']), None)
    if '--reel' in sys.argv:
        return reel(e, post, d, caption, hist, hist_p, rec)
    if rec and rec.get('uploaded') and '--force' not in sys.argv:
        raise SystemExit(f"이미 게시했습니다: {rec.get('permalink')} (다시 올리려면 --force)")
    if '--force' not in sys.argv and '--dry-run' not in sys.argv:
        dup = on_instagram(IG(e), caption, video=False)
        if dup:
            raise SystemExit(f'이미 게시했습니다 (인스타에 같은 글이 있음): {dup}')

    r2 = R2(e)
    urls = []
    for c in cards:
        key = f"sns/{post['slug']}/{c.stem}.jpg"
        r2.put(key, to_jpeg(c))
        urls.append(r2.presign(key))
    print(f'R2 업로드 {len(urls)}장 완료')
    with urllib.request.urlopen(urls[0], timeout=60) as r:
        assert r.status == 200 and r.headers.get('Content-Type', '').startswith('image/jpeg'), '서명 링크 확인 실패'
    print('서명 링크 확인 OK')
    if '--dry-run' in sys.argv:
        print('dry-run: 인스타에는 올리지 않았습니다.')
        return

    ig = IG(e)
    if len(urls) == 1:  # 한 장짜리(궁금증 노트 등): 사진 게시물
        car = ig.call('POST', f'{ig.uid}/media', image_url=urls[0], caption=caption)['id']
        ig.wait(car, '사진')
        return publish(ig, car, post, hist, hist_p, rec)
    children = []
    for i, u in enumerate(urls, 1):
        cid = ig.call('POST', f'{ig.uid}/media', image_url=u, is_carousel_item='true')['id']
        children.append(cid)
        print(f'  카드 {i}/{len(urls)} 등록')
    for i, cid in enumerate(children, 1):
        ig.wait(cid, f'카드 {i}')
    car = ig.call('POST', f'{ig.uid}/media', media_type='CAROUSEL', children=','.join(children), caption=caption)['id']
    ig.wait(car, '캐러셀')
    publish(ig, car, post, hist, hist_p, rec)


def publish(ig, car, post, hist, hist_p, rec):
    media = ig.call('POST', f'{ig.uid}/media_publish', creation_id=car)['id']
    link = ig.call('GET', media, fields='permalink').get('permalink')
    print('게시 완료:', link)
    if not rec:
        rec = {'id': post.get('id', ''), 'slug': post['slug'], 'name': post['name']}
        hist.append(rec)
    rec.update(uploaded=True, uploadedAt=dt.datetime.now().isoformat(timespec='minutes'), mediaId=media, permalink=link)
    hist_p.write_text(json.dumps(hist, ensure_ascii=False, indent=1), encoding='utf-8')


if __name__ == '__main__':
    main()
