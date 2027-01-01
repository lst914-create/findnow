"""예약 게시 큐. daily/queue.json 의 항목을 시각이 지나면 올립니다.

    python daily/queue.py                 # 목록
    python daily/queue.py --due-count     # 지금 올릴 개수만 출력 (워크플로용)
    python daily/queue.py --run           # 때가 된 것을 렌더 후 게시 (한 번에 한 건)
    python daily/queue.py --add posts/choryang.json 2026-12-25T12:00+09:00

queue.json: [{"post": "posts/choryang.json", "at": "2026-12-25T12:00:00+09:00", "done": false}]
GitHub 서버에 카드 이미지가 없으므로 게시 직전에 build.py 로 카드를 다시 그립니다.
"""
import datetime as dt, json, pathlib, subprocess, sys

sys.stdout.reconfigure(encoding='utf-8')
HERE = pathlib.Path(__file__).resolve().parent.parent
Q = HERE / 'daily' / 'queue.json'


def load():
    return json.loads(Q.read_text(encoding='utf-8')) if Q.exists() else []


def save(q):
    Q.write_text(json.dumps(q, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')


def due(q):
    now = dt.datetime.now(dt.timezone.utc)
    return [x for x in q if not x.get('done') and dt.datetime.fromisoformat(x['at']) <= now]


def main():
    q = load()
    if '--add' in sys.argv:
        i = sys.argv.index('--add')
        post, at = sys.argv[i + 1], dt.datetime.fromisoformat(sys.argv[i + 2]).isoformat()
        q.append({'post': post, 'at': at, 'done': False})
        save(q)
        print('추가:', post, at)
        return
    if '--due-count' in sys.argv:
        print(len(due(q)))
        return
    if '--run' in sys.argv:
        items = due(q)
        if not items:
            print('올릴 것 없음')
            return
        x = items[0]  # 한 번에 한 건 (나머지는 다음 시간에)
        subprocess.run([sys.executable, 'build.py', x['post']], cwd=HERE, check=True)  # 카드 + 릴스 영상
        fmt = json.loads((HERE / x['post']).read_text(encoding='utf-8')).get('format')
        story = fmt == 'story'
        # 부동산 이야기는 릴스만, 궁금증 노트는 사진 한 장, 청약은 캐러셀 + 릴스
        r = subprocess.run([sys.executable, 'upload_ig.py', x['post'], *(['--reel'] if story else [])], cwd=HERE, capture_output=True, text=True, encoding='utf-8')
        print(r.stdout, r.stderr)
        reel_ok = r.returncode == 0 and story
        if r.returncode == 0 and fmt not in ('story', 'quick'):  # 릴스는 덤: 실패해도 캐러셀 게시는 성공으로 둠
            rr = subprocess.run([sys.executable, 'upload_ig.py', x['post'], '--reel'], cwd=HERE, capture_output=True, text=True, encoding='utf-8')
            print(rr.stdout, rr.stderr)
            reel_ok = rr.returncode == 0
        if reel_ok:  # 같은 영상을 네이버 클립용 꾸러미로 (sns-queue.yml 이 clip-latest 릴리스에 올림)
            c = subprocess.run([sys.executable, '-I', 'daily/clip.py', x['post']], cwd=HERE, capture_output=True, text=True, encoding='utf-8')
            print(c.stdout, c.stderr)
        if r.returncode == 0 or '이미 게시했습니다' in (r.stdout + r.stderr):
            x['done'] = True
            x['postedAt'] = dt.datetime.now(dt.timezone.utc).isoformat(timespec='minutes')
        else:
            x['error'] = (r.stderr or r.stdout)[-400:]
            x['done'] = True  # 같은 오류로 매시간 재시도하지 않음. 고친 뒤 다시 --add
        save(q)
        if r.returncode != 0 and not x.get('postedAt'):
            raise SystemExit('게시 실패: ' + x['error'])
        return
    if '--has' in sys.argv:  # 그 시각에 이미 예약된 게 있으면 1
        at = dt.datetime.fromisoformat(sys.argv[sys.argv.index('--has') + 1])
        print(int(any(dt.datetime.fromisoformat(x['at']) == at for x in q)))
        return
    for x in q:
        print(('완료 ' if x.get('done') else '대기 ') + x['at'], x['post'], x.get('error', ''))


if __name__ == '__main__':
    main()
