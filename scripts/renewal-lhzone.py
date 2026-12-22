"""도심 공공주택 복합지구 경계 수집 (VWorld WFS lt_c_lhzone, LH 사업지구경계도).

출력: .tools/lhzone-geometry.json = {fetchedAt, rows:[{id, name, province, district, stage, designated,
       geometry, areaM2, sha256, date}]}
- id: LH 사업지구 코드(예: 11560LH2021001, 앞 5자리 시군구 코드, 7~10번째 지정 연도)
- stage: 지구지정(SA) / 실시계획승인(RA)
- district: 경계 중심점의 VWorld 주소(시군구)
- verified: 경계 안쪽 필지의 토지이용계획에 '도심 공공주택 복합지구(UDL200)'가 있는지

lt_c_lhzone은 경위도 좌표를 EPSG:5186이라고 표시해 두어, 4326으로 받으면 서버 변환이 깨진다.
5186으로 요청하면 저장된 경위도가 그대로 오는데, 이 값은 같은 지구의 LH 토지이용계획도
(lt_c_lhblpn, 4326으로 정상 제공)보다 경도 +0.000138°, 위도 +0.006928° 밀려 있다(지구 7곳에서
소수 6자리까지 같은 값). 이 차이를 빼서 쓰고, 필지 토지이용계획으로 한 번 더 확인한다.
실행: python -W ignore scripts/renewal-lhzone.py (.env.local의 VWORLD_API_KEY 사용)
"""
import sys, json, re, hashlib, datetime
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / '.tools' / 'geolibs'))
import requests
from shapely.geometry import shape, mapping
import shapely, pyproj, numpy as np

ROOT = Path(__file__).resolve().parent.parent
ENV = {m[1]: m[2] for l in (ROOT / '.env.local').read_text('utf8').splitlines() if (m := re.match(r'^([A-Z0-9_]+)=(.*)$', l.strip()))}
KEY, DOMAIN = ENV['VWORLD_API_KEY'], 'findnow.co.kr'
SHIFT = (0.000138, 0.006928)
STAGES = {'SA': '지구지정', 'RA': '실시계획승인'}
to_m = pyproj.Transformer.from_crs(4326, 5179, always_xy=True).transform
area_m2 = lambda g: shapely.transform(g, lambda c: np.column_stack(to_m(c[:, 0], c[:, 1]))).area
FILTER = ('<Filter><PropertyIsLike wildCard="*" singleChar="." escape="!"><PropertyName>zonename</PropertyName>'
          '<Literal>*공공주택 복합지구*</Literal></PropertyIsLike></Filter>')


def get(url, params):
    r = requests.get(url, params={**params, 'key': KEY, 'domain': DOMAIN}, timeout=120)
    r.raise_for_status()
    return r.json()


def district(point):
    """경계 중심점의 시도·시군구 (VWorld 주소 API)."""
    j = get('https://api.vworld.kr/req/address', dict(service='address', request='getAddress', version='2.0', crs='epsg:4326',
            point=f'{point.x},{point.y}', format='json', type='both', simple='false'))
    result = j['response'].get('result')
    if not result:
        raise RuntimeError('주소 없음 ' + json.dumps(j['response'], ensure_ascii=False)[:200])
    s = result[0]['structure']
    return s['level1'], s['level2']


def landuse_codes(point):
    """점이 있는 필지의 토지이용계획 용도지역지구 코드."""
    j = get('https://api.vworld.kr/req/address', dict(service='address', request='getAddress', version='2.0', crs='epsg:4326',
            point=f'{point.x},{point.y}', format='json', type='parcel', simple='false'))
    result = j['response'].get('result')
    s = result and result[0]['structure']
    lot = re.fullmatch(r'(산)?(\d+)(?:-(\d+))?', (s or {}).get('level5') or '')
    if not s or not lot or not re.fullmatch(r'\d{10}', s.get('level4LC') or ''):
        return set()
    # 주소 API는 법정동 코드(10자리)만 주므로 지번으로 PNU(19자리)를 만든다.
    pnu = s['level4LC'] + ('2' if lot[1] else '1') + lot[2].zfill(4) + (lot[3] or '0').zfill(4)
    rows = get('https://api.vworld.kr/ned/data/getLandUseAttr', dict(pnu=pnu, format='json', numOfRows='100'))
    return {r['prposAreaDstrcCode'] for r in rows.get('landUses', {}).get('field', [])}


def main():
    j = get('https://api.vworld.kr/req/wfs', dict(SERVICE='WFS', REQUEST='GetFeature', VERSION='1.1.0', TYPENAME='lt_c_lhzone',
            FILTER=FILTER, SRSNAME='EPSG:5186', OUTPUT='application/json', MAXFEATURES=1000))
    today = datetime.date.today().isoformat()
    rows = []
    for f in j['features']:
        p = f['properties']
        code, zone = p['zonecode'], p['zonename'].strip()
        assert re.fullmatch(r'\d{5}[A-Z]{2}\d{7}', code), code
        g = shapely.transform(shape(f['geometry']), lambda c: c - np.array(SHIFT)).buffer(0)
        assert g.geom_type in ('Polygon', 'MultiPolygon') and not g.is_empty, code
        inner = g.representative_point()
        province, sigungu = district(inner)
        verified = 'UDL200' in landuse_codes(inner)
        assert sigungu, code
        # "서울 신길2 도심 공공주택 복합지구" → "신길2 도심공공주택복합지구"
        name = re.sub(r'^(서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주)(특별시|광역시|특별자치시|도)?\s*', '', zone)
        name = re.sub(r'^' + re.escape(sigungu) + r'\s+', '', name)
        name = re.sub(r'\s*도심\s*공공주택\s*복합지구$', ' 도심공공주택복합지구', name).strip()
        geometry = json.loads(json.dumps(mapping(g)), parse_float=lambda v: round(float(v), 7))
        rows.append(dict(id=code, name=name, zoneName=zone, province=province, district=sigungu,
                         stage=STAGES.get(p.get('cat_cde'), p.get('cat_nam') or ''), designated=int(code[7:11]),
                         geometry=geometry, areaM2=round(area_m2(g), 1),
                         verified=verified, point=dict(lat=round(inner.y, 7), lng=round(inner.x, 7)), sha256=hashlib.sha256(json.dumps(geometry, sort_keys=True).encode()).hexdigest(), date=today))
    rows.sort(key=lambda r: r['id'])
    out = ROOT / '.tools' / 'lhzone-geometry.json'
    out.write_text(json.dumps({'fetchedAt': today, 'rows': rows}, ensure_ascii=False), 'utf8')
    print('verified', sum(r['verified'] for r in rows), '/', len(rows))
    print('lhzone', len(rows), {s: sum(r['stage'] == s for r in rows) for s in set(r['stage'] for r in rows)})
    for r in rows:
        print(' ', r['id'], r['province'], r['district'], r['name'], r['stage'], r['areaM2'], '' if r['verified'] else '미확인')


if __name__ == '__main__':
    main()
