"""부동산 이야기 릴스 나레이션.

장면(beat)마다 문장을 음성으로 만들고, 그 길이에 맞춰 장면 시간을 늘린 뒤 한 줄의 음성 트랙으로 이어 붙입니다.
- 음성: Supertonic 3 (공개 모델, OpenRAIL-M) 남성 M2. 가입·키 없이 GitHub 서버에서 직접 만듭니다.
  라이선스상 AI 음성임을 밝혀야 하므로 캡션에 AI_NOTE 를 붙입니다(upload_ig.py).
  모델은 Hugging Face 에서 받고, 안 되면 R2 sns/tts/supertonic-3/ 에 보관한 사본을 씁니다.
- AZURE_SPEECH_KEY 가 있으면 Azure(ko-KR-InJoonNeural)를 대신 씁니다.
- 음성을 만들 수 없으면 None(배경음으로 만듦).
- --preview-tts 는 Supertonic 이 없는 내 PC 미리보기용(Edge 읽어주기, 게시용 아님)
읽을 문장: beat.say (없으면 자막 text에서 태그를 뺀 것), 마지막 화면은 story.endSay.
"""
import hashlib, html, pathlib, re, subprocess, sys, urllib.request
from ko_read import ko_read

VOICE = 'ko-KR-InJoonNeural'
RATE = '+15%'
ST_VOICE, ST_SPEED = 'M2', 1.1
AI_NOTE = '🔊 이 영상의 나레이션은 AI 음성입니다.'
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


_ST = None


def _supertonic(env):
    """Supertonic 모델을 불러옵니다. 설치돼 있지 않으면 None."""
    global _ST
    if _ST is None:
        try:
            from supertonic import TTS
        except ImportError:
            return None
        try:
            _ST = TTS(auto_download=True)
        except Exception as e:  # Hugging Face 에서 못 받으면 R2 사본
            print('Supertonic 모델을 Hugging Face 에서 못 받아 R2 사본을 씁니다:', e)
            import upload_ig
            r2, md = upload_ig.R2(env), pathlib.Path.home() / '.cache' / 'supertonic3-r2'
            for rel in ['config.json', 'onnx/tts.json', 'onnx/unicode_indexer.json', 'onnx/duration_predictor.onnx',
                        'onnx/text_encoder.onnx', 'onnx/vector_estimator.onnx', 'onnx/vocoder.onnx',
                        *[f'voice_styles/{v}{i}.json' for v in 'MF' for i in range(1, 6)]]:
                f = md / rel
                if not f.exists():
                    f.parent.mkdir(parents=True, exist_ok=True)
                    f.write_bytes(urllib.request.urlopen(r2.presign(f'sns/tts/supertonic-3/{rel}'), timeout=300).read())
            _ST = TTS(model_dir=md, auto_download=False)
        _ST.style = _ST.get_voice_style(voice_name=ST_VOICE)
    return _ST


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
    key, region = (env.get('AZURE_SPEECH_KEY') or '').strip(), env.get('AZURE_SPEECH_REGION') or 'koreacentral'
    st = None if key else _supertonic(env)
    engine = 'Azure' if key else 'Supertonic' if st else '미리보기용 Edge' if preview else None
    if not engine:
        print('나레이션 음성을 만들 수 없어(supertonic 미설치) 배경음으로 만듭니다.')
        return None
    S = post['story']
    lines = [b.get('say') or spoken(b['text']) for b in S['beats']] + [S.get('endSay') or END_SAY]
    lines = [ko_read(x) for x in lines]  # 숫자·기호를 한국어 읽기로 (1962년 -> 천구백육십이년)
    cache = out / 'narr'
    cache.mkdir(exist_ok=True)
    clips = []
    for t in lines:
        h = hashlib.sha1(f'{engine}{VOICE}{RATE}{ST_VOICE}{ST_SPEED}{t}'.encode()).hexdigest()[:16]
        f = cache / (h + ('.src.wav' if st else '.mp3'))
        if not f.exists():
            if key:
                f.write_bytes(_azure(t, key, region))
            elif st:
                wav, _ = st.synthesize(t, voice_style=st.style, lang='ko', speed=ST_SPEED)
                st.save_audio(wav, str(f))
            else:
                _edge(t, f)
        w = cache / (h + '.wav')  # 앞뒤 무음 제거 (음성 파일마다 0.3~1초씩 붙어 있음)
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
    fl += ''.join(f'[a{i}]' for i in range(len(secs))) + f'concat=n={len(secs)}:v=0:a=1,loudnorm=I=-16:TP=-1.5:LRA=11,aresample=44100[out]'
    track = out / 'narration.m4a'
    subprocess.run(args + ['-filter_complex', fl, '-map', '[out]', '-c:a', 'aac', '-b:a', '128k', str(track)], check=True)
    print(f"나레이션: {len(lines)}문장, {sum(secs):.1f}s ({engine})")
    return track
