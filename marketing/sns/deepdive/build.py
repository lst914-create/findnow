"""단지 딥다이브 카드뉴스·쇼츠 생성기.

posts/<이름>.json 에 조사한 내용을 채운 뒤 실행합니다.
    python build.py posts/armusee.json            # 카드 + 쇼츠 + 캡션
    python build.py posts/armusee.json --no-video
결과: ../out/deepdive-<slug>/
"""
import argparse, asyncio, datetime as dt, json, pathlib, shutil, subprocess, urllib.request

HERE = pathlib.Path(__file__).parent
MUSIC = HERE.parent / 'assets' / 'music'
# 릴스 배경음 (Pixabay, assets/music/CREDITS.md). 분위기가 번갈아 나오게 차분한 비트·밝은 곡 순서.
TRACKS = ['smooth', 'big-picture', 'chill-vlog', 'radiant-sun']


def music_for(post):
    """날짜 순으로 곡을 돌림. post.music 으로 지정 가능. 파일은 공개 저장소에 두지 않고 R2(sns/music/)에서 받음."""
    name = post.get('music') or TRACKS[dt.date.today().toordinal() % len(TRACKS)]
    f = MUSIC / f'{name}.mp3'
    if not f.exists():
        try:
            import upload_ig
            r2 = upload_ig.R2(upload_ig.env())
            MUSIC.mkdir(parents=True, exist_ok=True)
            f.write_bytes(urllib.request.urlopen(r2.presign(f'sns/music/{name}.mp3'), timeout=60).read())
        except Exception as e:
            print('배경음을 못 받아 무음으로 만듭니다:', e)
            return None
    print('배경음:', name)
    return f


async def render(out, video, music=None, voice=None):
    from playwright.async_api import async_playwright
    async with async_playwright() as p:
        b = await p.chromium.launch()
        errs = []
        pg = await b.new_page(viewport={'width': 1200, 'height': 1400})
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto((out / ('cards.html' if (out / 'cards.html').exists() else 'shorts.html')).as_uri())
        await pg.evaluate('document.fonts.ready')
        await pg.wait_for_function('[...document.images].every(i => i.complete)', timeout=60000)
        await pg.wait_for_timeout(600)
        if errs:
            raise SystemExit('cards.html 오류: ' + '; '.join(errs))
        (out / 'cards').mkdir(exist_ok=True)
        for old in (out / 'cards').glob('*.png'): old.unlink()
        i = 0
        for i, el in enumerate(await pg.query_selector_all('.slide'), 1):
            await el.screenshot(path=str(out / 'cards' / f'{i:02d}.png'))
        print('cards:', i)
        if video:
            import imageio_ffmpeg
            pg = await b.new_page(viewport={'width': 1080, 'height': 1920})
            pg.on('pageerror', lambda e: errs.append(str(e)))
            await pg.goto((out / 'shorts.html').as_uri())
            await pg.evaluate('document.fonts.ready')
            await pg.wait_for_function('[...document.images].every(i => i.complete)', timeout=60000)
            await pg.wait_for_timeout(600)
            if errs:
                raise SystemExit('shorts.html 오류: ' + '; '.join(errs))
            dur, fps = await pg.evaluate('DURATION'), 30
            ff = subprocess.Popen([imageio_ffmpeg.get_ffmpeg_exe(), '-y', '-loglevel', 'error',
                '-f', 'image2pipe', '-framerate', str(fps), '-i', '-',
                *(['-i', str(voice), '-map', '0:v', '-map', '1:a', '-b:a', '128k'] if voice else
                  ['-stream_loop', '-1', '-i', str(music), '-map', '0:v', '-map', '1:a',
                   '-af', f'volume=0.45,afade=t=in:d=0.6,afade=t=out:st={max(dur - 1.8, 0):.2f}:d=1.8', '-b:a', '160k']
                  if music else ['-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo']), '-shortest',
                '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-color_range', 'tv', '-crf', '18',
                '-c:a', 'aac', '-movflags', '+faststart', str(out / 'shorts.mp4')], stdin=subprocess.PIPE)
            for f in range(int(fps * dur)):
                await pg.evaluate(f'render({f / fps})')
                ff.stdin.write(await pg.screenshot(type='jpeg', quality=92))
            ff.stdin.close(); ff.wait()
            print(f'shorts: {dur:.1f}s')
            sheet = out.parent / f"릴스-한눈에-{out.name.removeprefix('deepdive-')}.jpg"  # 검수용: 12장면을 한 장에
            subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), '-y', '-loglevel', 'error', '-i', str(out / 'shorts.mp4'),
                '-vf', f'fps=12/{dur:.2f},scale=270:480,tile=6x2', '-frames:v', '1', str(sheet)], check=True)
            print('sheet:', sheet.name)
        await b.close()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('post')
    ap.add_argument('--no-video', action='store_true')
    ap.add_argument('--preview-tts', action='store_true', help='나레이션 미리보기(내 PC 전용, 게시 금지)')
    a = ap.parse_args()
    post = json.loads(pathlib.Path(a.post).read_text(encoding='utf-8'))
    out = HERE.parent / 'out' / f"deepdive-{post['slug']}"
    out.mkdir(parents=True, exist_ok=True)
    shot = post.get('siteShot', 'site-subs.png')
    tmp = ['cards.html', 'shorts.html', 'photos.js', 'post.js', shot]
    if post.get('format') == 'story':  # 부동산 이야기: 카드 없이 릴스만 (story.html)
        (out / 'cards.html').unlink(missing_ok=True)
        shutil.copy(HERE / 'story.html', out / 'shorts.html')
    else:
        shutil.copy(HERE / post.get('template', 'cards.html'), out / 'cards.html')  # 주제형은 template: topic.html
        if not post.get('template') and (HERE / 'shorts.html').exists(): shutil.copy(HERE / 'shorts.html', out / 'shorts.html')
    shutil.copy(HERE / 'photos.js', out / 'photos.js')
    shutil.copy(HERE.parent / 'assets' / shot, out / shot)
    for v in (post.get('photos') or {}).values():  # 직접 찍은 사진: deepdive/photos/<파일명>
        if (HERE / 'photos' / v).is_file():
            shutil.copy(HERE / 'photos' / v, out / v); tmp.append(v)
    video = not a.no_video and (out / 'shorts.html').exists()
    voice = None
    if video and post.get('format') == 'story':  # 이야기 릴스는 음악 대신 나레이션 (장면 길이를 음성에 맞춤)
        import narrate, upload_ig
        try:
            voice = narrate.narrate(post, out, upload_ig.env(), a.preview_tts)
        except Exception as e:
            print('나레이션 실패, 배경음으로 만듭니다:', e)
    (out / 'post.js').write_text('window.POST=' + json.dumps(post, ensure_ascii=False) + ';', encoding='utf-8')
    cap = HERE / 'posts' / (pathlib.Path(a.post).stem + '.caption.txt')
    if cap.exists(): shutil.copy(cap, out / 'caption.txt')
    asyncio.run(render(out, video, music_for(post) if video and not voice else None, voice))
    for f in tmp:
        (out / f).unlink(missing_ok=True)
    print('done:', out)


if __name__ == '__main__':
    main()
