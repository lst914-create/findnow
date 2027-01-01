"""네이버 클립용 꾸러미 만들기 (클립은 공식 업로드 API가 없어 사용자가 정해 둔 도구로 올림).

    python daily/clip.py posts/story-mapo.json

인스타에 올린 릴스 영상과 같은 영상 + 클립에 맞춘 제목·설명을 ../out/clip/ 에 만듭니다.
  clip.mp4     세로 영상 (인스타 릴스와 같은 파일)
  title.txt    제목 한 줄
  caption.txt  설명 (해시태그 포함)
  clip.json    {date, slug, title, caption, instagram, video, made_at}
sns-queue.yml 이 이 폴더를 GitHub 릴리스 clip-latest 에 올려, 늘 같은 주소로 받을 수 있게 합니다:
  https://github.com/lst914-create/findnow/releases/download/clip-latest/clip.mp4  (title.txt, caption.txt, clip.json 도 같은 자리)
"""
import datetime as dt, json, pathlib, re, shutil, sys

sys.stdout.reconfigure(encoding='utf-8')
HERE = pathlib.Path(__file__).resolve().parent.parent
OUT = HERE.parent / 'out'
MAX_TAGS = 10
AI_NOTE = '🔊 이 영상의 나레이션은 AI 음성입니다.'


def plain(s):
    return re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', s.replace('<br>', ' '))).strip()


def build(post_path):
    post = json.loads((HERE / post_path).read_text(encoding='utf-8'))
    d = OUT / f"deepdive-{post['slug']}"
    mp4 = d / 'shorts.mp4'
    if not mp4.exists():
        raise SystemExit(f'{mp4} 가 없습니다 (릴스 영상을 먼저 만드세요).')
    cap_file = HERE / 'posts' / (pathlib.Path(post_path).stem + '.caption.txt')
    caption = cap_file.read_text(encoding='utf-8').strip()

    if post.get('format') == 'story':
        title = plain(post['story']['hook'])
    else:
        title = plain(caption.splitlines()[0])
    title = re.sub(r'[\U0001F000-\U0001FAFF\u2600-\u27BF\uFE0F]', '', title).strip()[:60]

    # 인스타 전용 문구 정리: "(프로필 링크)" 빼기, 해시태그는 끝에 최대 10개
    body, tags = [], []
    for line in caption.splitlines():
        found = re.findall(r'#[^\s#]+', line)
        rest = re.sub(r'#[^\s#]+', '', line).strip()
        tags += [t for t in found if t not in tags]
        if found and not rest:
            continue
        body.append(line.replace('(프로필 링크)', '').replace('프로필 링크', '').rstrip())
    text = '\n'.join(body).strip()
    text = re.sub(r'\n{3,}', '\n\n', text)
    if (d / 'narration.m4a').exists() and 'AI 음성' not in text:
        text += '\n\n' + AI_NOTE
    if len(tags) > MAX_TAGS:  # 많으면 앞에서부터 자르되 #찾아줘 는 남김
        tags = [t for t in tags if t != '#찾아줘'][:MAX_TAGS - 1] + (['#찾아줘'] if '#찾아줘' in tags else [])
    if tags:
        text += '\n\n' + ' '.join(tags[:MAX_TAGS])

    hist_p = HERE / 'history.json'
    hist = json.loads(hist_p.read_text(encoding='utf-8')) if hist_p.exists() else []
    rec = next((h for h in hist if h['slug'] == post['slug']), {})
    insta = (rec.get('reel') or {}).get('permalink') or rec.get('permalink') or ''

    dest = OUT / 'clip'
    if dest.exists():
        shutil.rmtree(dest)
    dest.mkdir(parents=True)
    shutil.copy(mp4, dest / 'clip.mp4')
    (dest / 'title.txt').write_text(title + '\n', encoding='utf-8')
    (dest / 'caption.txt').write_text(text + '\n', encoding='utf-8')
    kst = dt.timezone(dt.timedelta(hours=9))
    meta = {'date': dt.datetime.now(kst).date().isoformat(), 'slug': post['slug'], 'title': title, 'caption': text,
            'instagram': insta, 'video': 'clip.mp4', 'made_at': dt.datetime.now(kst).isoformat(timespec='minutes')}
    (dest / 'clip.json').write_text(json.dumps(meta, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    print(f'클립 꾸러미: {title} ({mp4.stat().st_size // 1024 // 1024}MB, 해시태그 {min(len(tags), MAX_TAGS)}개)')
    return dest


if __name__ == '__main__':
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    build(sys.argv[1])
