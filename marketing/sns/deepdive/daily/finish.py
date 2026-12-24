"""렌더가 끝난 포스트를 기록하고, 검토용 한눈에 이미지와 미리보기 페이지를 만듭니다.

    python daily/finish.py posts/<이름>.json

- history.json 에 {id, slug, name, made, uploaded:false} 추가(이미 있으면 갱신)
- out/카드뉴스-한눈에-<slug>.jpg 생성
- out/preview.html 을 '업로드 대기 → 업로드 완료' 순으로 다시 만듦
"""
import datetime as dt, glob, json, pathlib, sys

sys.stdout.reconfigure(encoding='utf-8')
HERE = pathlib.Path(__file__).resolve().parent.parent
OUT = HERE.parent / 'out'


def load_hist():
    p = HERE / 'history.json'
    return json.loads(p.read_text(encoding='utf-8')) if p.exists() else []


def save_hist(h):
    (HERE / 'history.json').write_text(json.dumps(h, ensure_ascii=False, indent=1), encoding='utf-8')


def sheet(slug):
    from PIL import Image
    fs = sorted(glob.glob(str(OUT / f'deepdive-{slug}' / 'cards' / '*.png')))
    W, H = 540, 675
    cols = 5 if len(fs) == 10 else 4
    s = Image.new('RGB', (W * cols, H * ((len(fs) + cols - 1) // cols)), (27, 29, 34))
    for k, f in enumerate(fs):
        s.paste(Image.open(f).resize((W, H), Image.LANCZOS), ((k % cols) * W, (k // cols) * H))
    p = OUT / f'카드뉴스-한눈에-{slug}.jpg'
    s.save(p, quality=88)
    return p


def preview(hist):
    sec = []
    for h in sorted(hist, key=lambda x: (x.get('uploaded', False), x.get('made', '')), reverse=False):
        d = f"deepdive-{h['slug']}"
        n = len(glob.glob(str(OUT / d / 'cards' / '*.png')))
        cards = ''.join(f'<a href="{d}/cards/{i:02d}.png" target="_blank"><img src="{d}/cards/{i:02d}.png" loading="lazy"></a>' for i in range(1, n + 1))
        state = '업로드 완료' if h.get('uploaded') else '업로드 대기'
        sec.append(f'<section><h2>{h["name"]} <small class="{"up" if h.get("uploaded") else "wait"}">{state}</small> <small>{h.get("note", "")}</small></h2>'
                   f'<div class="row">{cards}</div><p class="cap">만든 날 {h.get("made", "")} · '
                   f'<a href="{d}/caption.txt" target="_blank">캡션</a> · <a href="{d}/shorts.mp4" target="_blank">쇼츠</a> · 업로드: '
                   f'<code>python marketing/sns/deepdive/upload_ig.py {h["post"]}</code></p></section>')
    (OUT / 'preview.html').write_text(f'''<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>찾아줘 카드뉴스 검토</title>
<style>body{{margin:0;background:#1b1d22;color:#eee;font-family:"Malgun Gothic",sans-serif;padding:28px}}
h1{{font-size:26px;margin:0 0 6px}}.sub{{color:#9aa;margin:0 0 24px;font-size:14px}}
h2{{font-size:20px;margin:28px 0 10px}}h2 small{{color:#9aa;font-weight:600;font-size:14px;margin-left:8px}}
h2 small.wait{{color:#ffd84d}}h2 small.up{{color:#4ade80}}
.row{{display:flex;gap:10px;overflow-x:auto;padding-bottom:10px}}.row img{{width:300px;height:375px;border-radius:6px;display:block;flex:none}}
.cap{{font-size:13px;color:#9aa}}a{{color:#8fb4ff}}code{{background:#2a2d34;padding:2px 6px;border-radius:4px;color:#ddd}}</style></head><body>
<h1>찾아줘 카드뉴스 검토</h1><p class="sub">인스타 피드 크기(300px)로 보여줍니다. 카드를 누르면 원본(1080×1350)이 열립니다.</p>
{''.join(sec)}</body></html>''', encoding='utf-8')


def main():
    post_path = sys.argv[1]
    post = json.loads((HERE / post_path if not pathlib.Path(post_path).is_absolute() else pathlib.Path(post_path)).read_text(encoding='utf-8'))
    hist = load_hist()
    rec = next((h for h in hist if h['slug'] == post['slug']), None)
    if not rec:
        rec = {'id': post.get('id', ''), 'slug': post['slug'], 'name': post['name'], 'uploaded': False}
        hist.append(rec)
    rec.update(post=str(pathlib.PurePosixPath('posts') / pathlib.Path(post_path).name), made=dt.date.today().isoformat(),
               note=post.get('historyNote', ''))
    save_hist(hist)
    p = sheet(post['slug'])
    preview(hist)
    print('한눈에:', p)
    print('미리보기:', OUT / 'preview.html')


if __name__ == '__main__':
    main()
