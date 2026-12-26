# 매일 카드뉴스 만들기 (찾아줘 · findnow.co.kr)

매일 오전 7시 예약 작업이 이 문서대로 단지 하나를 분석해 카드뉴스 10장, 쇼츠, 캡션을 만들고,
검수를 통과하면 인스타그램에 자동 게시합니다.
실행 위치: GitHub Actions `.github/workflows/sns-daily.yml` (PC가 꺼져 있어도 돕니다).
이 문서를 따르는 쪽(Claude)은 **업로드하지 않고**, 검수를 통과하면 `daily/ready.txt`에 `posts/<slug>.json` 한 줄만 씁니다. 게시는 워크플로의 다음 단계가 합니다.

작업 폴더: `C:\Users\PC\Desktop\streamlit-detail-page\chajwo\marketing\sns\deepdive`
(아래 명령은 모두 이 폴더에서 실행)

## 1. 단지 고르기
```
python daily/pick.py
```
- 1순위를 고릅니다. 이미 만든 단지(history.json)는 자동 제외됩니다.
- 후보가 없으면 만들지 말고 "오늘은 10일 안에 접수하는 새 공고가 없음"으로 끝냅니다.
- 같은 날 같은 지역·같은 시공사가 연달아 나오면 2순위를 써도 됩니다.

## 2. 자료 모으기
```
python -I daily/research.py <id>
```
`work/<id>/` 에 `notice.txt`(공고문 원문), `research.json`(분양가·좌표·주변 실거래·역/학교/공원)이 생깁니다.

공고문에서 꼭 확인할 것 (원문 그대로, 추측 금지):
- 공급 규모(동·층·총세대), 시공사, 입주 예정, 이번 공급 세대·타입
- 신청 자격(거주지역 제한, 무주택 요건, 통장 필요 여부), 재당첨 제한, 전매제한, 거주의무, 분양가상한제 여부
- 층·타입별 분양가, 계약금/중도금/잔금 비율과 일정, 중도금 대출(이자후불·무이자·알선 없음)
- 접수일·당첨자 발표·계약일·장소
- 해석이 애매한 조항은 카드에 "공고문 확인 필요"로 적고 단정하지 않습니다.

주변 시세: `research.json`의 comps 중 3곳(가까운 곳, 최근 준공, 거래 많은 곳 순)을 골라 전용 84㎡(또는 주력 평형) 최근 1년 해제 제외 최고가를 씁니다. 날짜·층을 함께 적습니다.

## 3. 포스트 작성
- `posts/<slug>.json` : 기존 `posts/dongtan6.json`(일반 무순위), `posts/armusee.json`(큰 단지), `posts/choryang.json`(지역 제한)을 그대로 본떠 같은 필드를 모두 채웁니다.
  - 릴스(shorts.html)용 짧은 문구도 채웁니다: `why.short`, `rules.short`, `prices.shortHead`, `comps.short`, `map.short`, `verdict.shortTitle`·`shortBody`·`shortCta` (각 2줄 이내, 큰 글씨로 들어감). 비우면 카드용 문구로 대체됩니다.
  - `id`(공고 id), `slug`(영문-YYYYMMDD 접수일), `name`, `shortName`, `historyNote`("접수 M/D")
  - 일반분양(무순위가 아님)이면 why 카드는 "남은 세대" 대신 "이번 공급 세대 / 전체 세대"로, 줍줍 표현을 빼고 "청약"으로 씁니다.
  - `photos` : `photos.js`의 LIB 이름 중 지역에 맞는 것(부산이면 busan_*). 같은 사진이 두 카드에 겹치지 않게.
- `posts/<slug>.caption.txt` : 기존 caption.txt 형식. 2,200자·해시태그 30개 이하. 끝에 출처(청약홈 공고 링크, 국토교통부 실거래가)와 findnow.co.kr.
- 문체: 한 카드에 메시지 하나, 헤드라인은 2줄 이내. "로또", "무조건", "강력 추천" 같은 단정·과장 금지. 한줄 의견은 장단점을 함께 적습니다.

## 4. 렌더·검수
```
python build.py posts/<slug>.json --no-video
python daily/finish.py posts/<slug>.json
```
- `../out/카드뉴스-한눈에-<slug>.jpg`(10장이 한 장에 모인 이미지)를 Read로 열어 눈으로 확인합니다: 글자 겹침·잘림, 빈 헤드라인, 표가 아래 footer에 닿는지, 사진이 지역과 안 맞는지(다른 도시 역 이름 간판 등).
- 문제가 있으면 JSON을 고쳐 다시 렌더합니다.
- 카드는 반드시 10장 이하(인스타 캐러셀 제한).

## 5. 게시 준비와 보고
아래를 모두 만족하면 `daily/ready.txt`에 `posts/<slug>.json` 한 줄을 씁니다. 하나라도 안 되면 쓰지 않습니다.
1. 카드가 2~10장이고 글자 겹침·잘림·빈 헤드라인·footer에 닿는 표가 없다
2. 분양가·세대수·접수일을 공고문 원문(`work/<id>/notice.txt`)과 다시 대조했다
3. 지역과 안 맞는 사진(다른 도시 이름이 보이는 간판 등)이 없다
4. 캡션이 2,200자·해시태그 30개 이하

`daily/report.md`에 한국어로 짧게: 단지명·접수일, 핵심 숫자 3개(분양가·주변 최고가·세대수), "확인 필요"로 남긴 항목, 게시 준비 여부(안 됐으면 이유).
