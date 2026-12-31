"""부동산 이야기 릴스 나레이션.

장면(beat)마다 문장을 음성으로 만들고, 그 길이에 맞춰 장면 시간을 늘린 뒤 한 줄의 음성 트랙으로 이어 붙입니다.
- 음성: Azure Speech(무료 등급 F0, 월 50만 자) ko-KR-InJoonNeural. 키: AZURE_SPEECH_KEY, AZURE_SPEECH_REGION
- 키가 없으면 나레이션 없이(배경음으로) 만듭니다.
- --preview-tts 는 내 PC 미리보기 전용(Edge 읽어주기, 게시용 아님)
읽을 문장: beat.say (없으면 자막 text에서 태그를 뺀 것), 마지막 화면은 story.endSay.
"""
import hashlib, html, pathlib, re, subprocess, sys, urllib.request

VOICE = 'ko-KR-InJoonNeural'
RATE = '+15%'
END_SAY = '우리 동네 재건축, 재개발 정보는 찾아줘에서 확인하세요.'


def spoken(t):
    return re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', t.replace('<br>', ' '))).strip()


def _azure(text, key, region):
    ssml = (f"<speak version='1.0' xml:lang='ko-KR'><voice name='{VOICE}'>"
            f"<prosody rate='{RATE}'>{html.escape(text)}</prosody></voice></speak>")
    req = urllib.request.Request(f'https://{region}.tts.speech.microsoft.com/cognitiveservices/v1', data=ssml.encode(),
        headers={'Ocp-Apim-Subscription-Key': key, 'Content-Type': 'application/ssml+xml',
                 'X-Microsoft-OutputFormat': 'audio-24khz-96kbitrate-mono-mp3', 'User-Agent': 'findnow-sns'})
    return urllib.request.urlopen(req, timeout=60).read()


def _edge(text, f):
    subprocess.run([sys.executable, '-m', 'edge_tts', '--voice', VOICE, f'--rate={RATE}', '--text', text,
                    '--write-media', str(f)], check=True, capture_output=True)


def _dur(ff, f):
    r = subprocess.run([ff, '-i', str(f)], capture_output=True, text=True, encoding='utf-8', errors='replace')
    h, m, s = re.search(r'Duration: (\d+):(\d+):([\d.]+)', r.stderr).groups()
    return int(h) * 3600 + int(m) * 60 + float(s)


def narrate(post, out, env, preview=False):
    """post['story'] 의 beat.sec·endSec 을 음성 길이에 맞추고 out/narration.m4a 를 만듭니다. 실패하면 None."""
    import imageio_ffmpeg
    ff = imageio_ffmpeg.get_ffmpeg_exe()
    key, region = env.get('AZURE_SPEECH_KEY'), env.get('AZURE_SPEECH_REGION', 'koreacentral')
    if not key and not preview:
        print('나레이션 키(AZURE_SPEECH_KEY)가 없어 배경음으로 만듭니다.')
        return None
    S = post['story']
    lines = [b.get('say') or spoken(b['text']) for b in S['beats']] + [S.get('endSay') or END_SAY]
    cache = out / 'narr'
    cache.mkdir(exist_ok=True)
    clips = []
    for t in lines:
        f = cache / (hashlib.sha1(f'{VOICE}{RATE}{t}{bool(key)}'.encode()).hexdigest()[:16] + '.mp3')
        if not f.exists():
            if key:
                f.write_bytes(_azure(t, key, region))
            else:
                _edge(t, f)
        w = f.with_suffix(".wav")  # 앞뒤 무음 제거 (음성 파일마다 0.3~1초씩 붙어 있음)
        if not w.exists():
            trim = 'silenceremove=start_periods=1:start_threshold=-45dB'
            subprocess.run([ff, '-y', '-loglevel', 'error', '-i', str(f), '-af', f'{trim},areverse,{trim},areverse',
                            '-ar', '44100', str(w)], check=True)
        clips.append((w, _dur(ff, w)))
    for b, (_, d) in zip(S['beats'], clips):
        b['sec'] = round(max(d + 0.3, 2.2), 2)
    S['endSec'] = round(max(clips[-1][1] + 1.0, 4.0), 2)
    secs = [b['sec'] for b in S['beats']] + [S['endSec']]
    args = [ff, '-y', '-loglevel', 'error']
    for f, _ in clips:
        args += ['-i', str(f)]
    fl = ''.join(f'[{i}:a]adelay=150:all=1,apad,atrim=0:{s}[a{i}];' for i, s in enumerate(secs))
    fl += ''.join(f'[a{i}]' for i in range(len(secs))) + f'concat=n={len(secs)}:v=0:a=1[out]'
    track = out / 'narration.m4a'
    subprocess.run(args + ['-filter_complex', fl, '-map', '[out]', '-c:a', 'aac', '-b:a', '128k', str(track)], check=True)
    print(f"나레이션: {len(lines)}문장, {sum(secs):.1f}s ({'Azure' if key else '미리보기용 Edge'})")
    return track
