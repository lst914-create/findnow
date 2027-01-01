"""나레이션용: 숫자·기호를 한국어로 읽는 글자로 바꿉니다 (음성 엔진이 숫자를 어색하게 읽지 않도록).

    ko_read('1962년, 10층 11개동 1,158가구')  ->  '천구백육십이 년, 십 층 열한 개 동 천백오십팔 가구'

규칙
- 기본은 한자어 수(일, 이, 삼 ...): 년·월·일·층·가구·세대·원·%·㎡·평·호·회·위·분·초 등
- 세는 말(개·명·곳·가지·채·마리·번째·살·시간 등)은 99까지 고유어(한, 두, 세 ...)
- 6월·10월은 유월·시월, 콤마 숫자(1,158), 소수(3.5), 범위(1~3)도 처리
- 대문자 약어(GTX, LH, Y자형)는 알파벳 이름으로 읽음
"""
import re

DIG = '영일이삼사오육칠팔구'
SMALL = ['', '십', '백', '천']
BIG = ['', '만', '억', '조']


def sino(n):
    """정수를 한자어 수로 (1158 -> 천백오십팔)."""
    n = int(n)
    if n == 0:
        return '영'
    out, i = [], 0
    while n:
        n, chunk = divmod(n, 10000)
        if chunk:
            s = ''
            for p in range(3, -1, -1):
                d = chunk // 10 ** p % 10
                if d:
                    s += ('' if d == 1 and p else DIG[d]) + SMALL[p]
            # 만 단위 앞의 '일'은 생략 (일만 -> 만), 억 이상은 '일억'
            if s == '일' and i == 1:
                s = ''
            out.append(s + BIG[i])
        i += 1
    return ''.join(reversed(out))


ONES = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉']
TENS = ['', '열', '스물', '서른', '마흔', '쉰', '예순', '일흔', '여든', '아흔']


def native(n):
    """세는 말 앞의 고유어 수 (1~99). 20 -> 스무."""
    n = int(n)
    if not 0 < n < 100:
        return sino(n)
    t, o = divmod(n, 10)
    if n == 20:
        return '스무'
    return TENS[t] + ONES[o]


def number(s):
    """'1,158' / '3.5' 같은 숫자 글자를 한자어로."""
    s = s.replace(',', '')
    if '.' in s:
        a, b = s.split('.', 1)
        return sino(a) + '점' + ''.join(DIG[int(c)] for c in b)
    return sino(s)


# 고유어로 세는 말 (뒤에 붙는 단어). 긴 것부터.
NATIVE_UNITS = ['번째', '가지', '시간', '마리', '개', '명', '곳', '채', '살', '군데', '켤레', '그루', '잔', '권', '장', '벌']
# (개월·번·대는 뜻에 따라 읽기가 달라 한자어로 둠: 삼 개월, 이번 출구, 이십대)
UNIT_WORDS = {'%': ' 퍼센트', '％': ' 퍼센트', '㎡': ' 제곱미터', 'm²': ' 제곱미터', '㎞': ' 킬로미터', 'km': ' 킬로미터', 'm': ' 미터', '℃': ' 도'}
LETTERS = {c: n for c, n in zip('ABCDEFGHIJKLMNOPQRSTUVWXYZ',
           ['에이', '비', '씨', '디', '이', '에프', '지', '에이치', '아이', '제이', '케이', '엘', '엠', '엔', '오', '피', '큐', '알', '에스', '티', '유', '브이', '더블유', '엑스', '와이', '제트'])}

NUM = r'\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?'


WEEK = {'월': '월요일', '화': '화요일', '수': '수요일', '목': '목요일', '금': '금요일', '토': '토요일', '일': '일요일'}


def ko_read(text):
    t = text
    # 요일 괄호: 28일(월) -> 28일 월요일
    t = re.sub(r'\((월|화|수|목|금|토|일)\)', lambda m: ' ' + WEEK[m.group(1)], t)
    # 범위: 1~3 -> 일에서 삼
    t = re.sub(rf'({NUM})\s*[~∼]\s*(?=\d)', lambda m: number(m.group(1)) + '에서 ', t)
    # 단위 기호
    for k, v in UNIT_WORDS.items():
        t = re.sub(rf'({NUM})\s*{re.escape(k)}(?![A-Za-z])', lambda m: number(m.group(1)) + v, t)
    # 6월, 10월
    t = re.sub(r'(?<![\d,.])6월', '유월', t)
    t = re.sub(r'(?<![\d,.])10월', '시월', t)
    # 1만 -> 만 (1억은 일억)
    t = re.sub(r'(?<![\d,.])1만', '만', t)
    # 고유어 세는 말: 11개동 -> 열한개동, 3가지 -> 세가지 (소수·콤마·100 이상은 한자어)
    units = '|'.join(u + ('(?!월)' if u == '개' else '') for u in NATIVE_UNITS)
    t = re.sub(rf'(?<![\d.,])(\d{{1,2}})\s*(?={units})', lambda m: native(m.group(1)), t)
    # 나머지 숫자는 한자어 (1962년 -> 천구백육십이년, 8억 5,000만 -> 팔억 오천만)
    t = re.sub(NUM, lambda m: number(m.group(0)), t)
    # 대문자 약어: GTX-A -> 지티엑스 에이, Y자형 -> 와이자형
    t = re.sub(r'(?<=[A-Z])-(?=[A-Z])', ' ', t)
    t = re.sub(r'(?<![A-Za-z])[A-Z]{1,5}(?![a-z])', lambda m: ''.join(LETTERS[c] for c in m.group(0)), t)
    return re.sub(r'[ \t]{2,}', ' ', t).strip()


if __name__ == '__main__':
    import sys
    sys.stdout.reconfigure(encoding='utf-8')
    for s in sys.argv[1:] or [
        '1962년, 서울 마포구 도화동.', '처음 계획은 10층, 11개동 1,158가구', 'Y자형 6개동, 450세대',
        '건폐율 11%, 용적률 87%', '1991년 철거, 1994년 마포삼성아파트', '84㎡ 8억 5,000만 원, 취득세 약 1~3%',
        '6월 10일, 20가지, 3.5%, 101동 1202호, GTX-A', '12월 28일(월) 하루, 딱 2세대, 3개월 뒤', '10,000원 100명 1만 명'
    ]:
        print(s, '\n  ->', ko_read(s))
