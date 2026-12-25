"""단지 딥다이브 카드뉴스·쇼츠 생성기.

posts/<이름>.json 에 조사한 내용을 채운 뒤 실행합니다.
    python build.py posts/armusee.json            # 카드 + 쇼츠 + 캡션
    python build.py posts/armusee.json --no-video
결과: ../out/deepdive-<slug>/
"""
import argparse, asyncio, json, pathlib, shutil, subprocess

HERE = pathlib.Path(__file__).parent


async def render(out, video):
    from playwright.async_api import async_playwright
    async with async_playwright() as p:
        b = await p.chromium.launch()
        errs = []
        pg = await b.new_page(viewport={'width': 1200, 'height': 1400})
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto((out / 'cards.html').as_uri())
        await pg.evaluate('document.fonts.ready')
        await pg.wait_for_function('[...document.images].every(i => i.complete)', timeout=60000)
        await pg.wait_for_timeout(600)
        if errs:
            raise SystemExit('cards.html 오류: ' + '; '.join(errs))
        (out / 'cards').mkdir(exist_ok=True)
        for old in (out / 'cards').glob('*.png'): old.unlink()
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
                '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo', '-shortest',
                '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-color_range', 'tv', '-crf', '18',
                '-c:a', 'aac', '-movflags', '+faststart', str(out / 'shorts.mp4')], stdin=subprocess.PIPE)
            for f in range(int(fps * dur)):
                await pg.evaluate(f'render({f / fps})')
                ff.stdin.write(await pg.screenshot(type='jpeg', quality=92))
            ff.stdin.close(); ff.wait()
            print(f'shorts: {dur:.1f}s')
        await b.close()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('post')
    ap.add_argument('--no-video', action='store_true')
    a = ap.parse_args()
    post = json.loads(pathlib.Path(a.post).read_text(encoding='utf-8'))
    out = HERE.parent / 'out' / f"deepdive-{post['slug']}"
    out.mkdir(parents=True, exist_ok=True)
    shot = post.get('siteShot', 'site-subs.png')
    tmp = ['cards.html', 'shorts.html', 'photos.js', 'post.js', shot]
    shutil.copy(HERE / post.get('template', 'cards.html'), out / 'cards.html')  # 주제형은 template: topic.html
    if not post.get('template') and (HERE / 'shorts.html').exists(): shutil.copy(HERE / 'shorts.html', out / 'shorts.html')
    shutil.copy(HERE / 'photos.js', out / 'photos.js')
    shutil.copy(HERE.parent / 'assets' / shot, out / shot)
    for v in (post.get('photos') or {}).values():  # 직접 찍은 사진: deepdive/photos/<파일명>
        if (HERE / 'photos' / v).is_file():
            shutil.copy(HERE / 'photos' / v, out / v); tmp.append(v)
    (out / 'post.js').write_text('window.POST=' + json.dumps(post, ensure_ascii=False) + ';', encoding='utf-8')
    cap = HERE / 'posts' / (pathlib.Path(a.post).stem + '.caption.txt')
    if cap.exists(): shutil.copy(cap, out / 'caption.txt')
    asyncio.run(render(out, not a.no_video and (out / 'shorts.html').exists()))
    for f in tmp:
        (out / f).unlink(missing_ok=True)
    print('done:', out)


if __name__ == '__main__':
    main()
