"""Find official zone boundaries from parcel land-use records (토지이용계획).

Input : .tools/landuse-targets.json  (node --env-file=.env.local scripts/renewal-landuse-targets.cjs)
Output: .tools/landuse-geometry.json (import with renewal-daily.cjs --import-landuse)

For each target project the representative parcel's land-use rows are read. A parcel inside a
designated zone carries the zone code (UDT100 정비구역, UDK300 소규모주택정비사업 사업시행구역)
and the zone's management number (manageNo).
  A. UDT100 whose manageNo equals a VWorld zone polygon's mnum -> link to that polygon.
  B. otherwise -> walk neighbouring cadastral parcels (연속지적도), keep the ones whose land-use
     rows carry the same manageNo, and union them into the zone boundary.
All responses are cached under .tools/landuse/, so the run is resumable across days:
  python scripts/renewal-landuse.py [--budget 20000] [--workers 6]
"""
import sys, json, time, hashlib, math, threading, argparse, re
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, '.tools/geolibs')
import requests
from shapely.geometry import shape, mapping, box
from shapely.ops import unary_union, transform
from shapely.prepared import prep
import pyproj
import shapely
import numpy as np

ROOT = Path('.tools')
CACHE = ROOT / 'landuse'
(CACHE / 'pnu').mkdir(parents=True, exist_ok=True)
(CACHE / 'tiles').mkdir(parents=True, exist_ok=True)
TILE = 0.002            # ~200 m cadastral tiles
TOUCH = 1.5e-5          # ~1.5 m: parcels closer than this are neighbours
LIMIT = {'UDT100': 3000, 'UDK300': 400}  # parcel caps per zone (small-scale sites are a few blocks)


def env():
    values = {}
    for line in Path('.env.local').read_text('utf8').splitlines():
        m = re.match(r'^([A-Z0-9_]+)=(.*)$', line.strip())
        if m:
            values[m[1]] = m[2].strip().strip('"\'')
    return values


class Budget(Exception):
    pass


class Skip(Exception):
    """One parcel keeps failing while the service is up: treat it as outside the zone."""


class Client:
    PROBE = '4121010200104720012'  # 광명시 철산동 472-12: 응답이 확인된 필지

    def __init__(self, budget, pause=0.5, cooldowns=3):
        e = env()
        self.key = e['VWORLD_API_KEY']
        site = e.get('NEXT_PUBLIC_SITE_URL') or 'https://findnow.co.kr'
        self.domain = re.sub(r'^https?://', '', site).split('/')[0]
        self.budget = budget
        self.calls = 0
        self.lock = threading.Lock()
        self.stop = threading.Event()
        self.session = requests.Session()
        self.pause = pause          # 요청 사이 최소 간격(초): /ned/는 연속 호출에 약하다
        self.cooldowns = cooldowns  # 서버가 멈췄을 때 기다렸다 재개할 횟수
        self.last = 0.0
        self.failed = set()         # 이 필지만 계속 실패하는 경우 건너뛴 PNU

    def _once(self, url, params):
        with self.lock:
            wait = self.last + self.pause - time.time()
            if wait > 0:
                time.sleep(wait)
            self.last = time.time()
        for attempt in range(5):
            try:
                r = self.session.get(url, params={**params, 'key': self.key, 'domain': self.domain}, timeout=30)
                if r.status_code in (429, 500, 502, 503, 504):
                    time.sleep(3 * 2 ** attempt)
                    continue
                r.raise_for_status()
                try:
                    json.loads(r.text)
                except ValueError:
                    # 200인데 빈 응답이나 HTML이 오는 경우가 있다: 실패로 보고 다시 시도한다.
                    print('JSON 아닌 응답:', r.status_code, repr(r.text[:80]).replace(self.key, 'KEY'), flush=True)
                    time.sleep(3 * 2 ** attempt)
                    continue
                return r.text
            except requests.RequestException:
                time.sleep(3 * 2 ** attempt)
        return None

    def get(self, url, params):
        with self.lock:
            if self.stop.is_set() or self.calls >= self.budget:
                self.stop.set()
                raise Budget()
            self.calls += 1
        for round_ in range(self.cooldowns + 1):
            text = self._once(url, params)
            if text is not None:
                # 일일 한도 초과·인증 오류는 더 부르지 않고 저장 후 멈춘다.
                if re.search(r'LIMIT|INCORRECT_KEY|INVALID_KEY|UNAVAILABLE_KEY', text[:600]):
                    print('VWorld 한도/인증 응답, 중단:', text[:120].replace(self.key, 'KEY'), flush=True)
                    self.stop.set()
                    raise Budget()
                return text
            # 이 요청만 실패하는지(특정 필지 문제) 서버 전체가 멈췄는지 확인한다.
            if url.endswith('getLandUseAttr') and params.get('pnu') != self.PROBE:
                probe = self._once(url, {'pnu': self.PROBE, 'format': 'json', 'numOfRows': '5', 'pageNo': '1'})
                if probe is not None and 'landUses' in probe:
                    print('이 필지만 응답 실패, 건너뜀:', params.get('pnu'), flush=True)
                    raise Skip()
            if round_ < self.cooldowns:
                print(f'VWorld 응답 없음, {5 * (round_ + 1)}분 대기 후 재시도', flush=True)
                time.sleep(300 * (round_ + 1))
        # 서버가 계속 끊으면 진행분을 저장하고 멈춘다 (다음 실행에서 이어감).
        print('VWorld 응답 없음, 중단:', url.split('/')[-1], flush=True)
        self.stop.set()
        raise Budget()

    def landuse(self, pnu):
        file = CACHE / 'pnu' / (pnu + '.json')
        if file.exists():
            return json.loads(file.read_text('utf8'))
        if pnu in self.failed:
            return []
        try:
            text = self.get('https://api.vworld.kr/ned/data/getLandUseAttr',
                            {'pnu': pnu, 'format': 'json', 'numOfRows': '200', 'pageNo': '1'})
        except Skip:
            self.failed.add(pnu)
            return []
        data = json.loads(text)
        field = (data.get('landUses') or {}).get('field') or []
        if isinstance(field, dict):
            field = [field]
        rows = sorted({(f.get('prposAreaDstrcCode') or '', f.get('prposAreaDstrcCodeNm') or '', f.get('manageNo') or '', f.get('cnflcAt') or '')
                       for f in field})
        rows = [dict(code=c, name=n, manageNo=m, conflict=x) for c, n, m, x in rows]
        file.write_text(json.dumps(rows, ensure_ascii=False), 'utf8')
        return rows

    def tile(self, ix, iy):
        file = CACHE / 'tiles' / f'{ix}_{iy}.json'
        if file.exists():
            return json.loads(file.read_text('utf8'))
        x, y = ix * TILE, iy * TILE
        features = self._tile(x, y, TILE)
        file.write_text(json.dumps(features, ensure_ascii=False), 'utf8')
        return features

    def _tile(self, x, y, size):
        text = self.get('https://api.vworld.kr/req/wfs', {
            'SERVICE': 'WFS', 'REQUEST': 'GetFeature', 'TYPENAME': 'lp_pa_cbnd_bubun', 'VERSION': '1.1.0',
            'OUTPUT': 'application/json', 'SRSNAME': 'EPSG:4326', 'MAXFEATURES': '1000',
            'BBOX': f'{y},{x},{y + size},{x + size},EPSG:4326'})
        data = json.loads(text)
        found = data.get('features')
        if not isinstance(found, list):
            raise RuntimeError('No WFS collection')
        if len(found) >= 1000:
            half = size / 2
            parts = [self._tile(x + dx, y + dy, half) for dx in (0, half) for dy in (0, half)]
            return list({f['pnu']: f for p in parts for f in p}.values())
        return [{'pnu': f['properties']['pnu'], 'jibun': f['properties'].get('jibun'), 'geometry': f['geometry']} for f in found]


class Cadastre:
    """In-memory parcel index built from cached tiles."""
    def __init__(self, client):
        self.client = client
        self.loaded = set()
        self.parcels = {}
        self.jibun = {}
        self.cells = {}

    def ensure(self, bounds):
        minx, miny, maxx, maxy = bounds
        for ix in range(math.floor(minx / TILE), math.floor(maxx / TILE) + 1):
            for iy in range(math.floor(miny / TILE), math.floor(maxy / TILE) + 1):
                if (ix, iy) in self.loaded:
                    continue
                for f in self.client.tile(ix, iy):
                    if f['pnu'] in self.parcels:
                        continue
                    g = shape(f['geometry'])
                    if not g.is_valid:
                        g = g.buffer(0)
                    self.parcels[f['pnu']] = g
                    self.jibun[f['pnu']] = f.get('jibun') or ''
                    self.cells.setdefault((ix, iy), []).append(f['pnu'])
                self.loaded.add((ix, iy))

    def near(self, geom):
        b = geom.buffer(TOUCH)
        self.ensure(b.bounds)
        minx, miny, maxx, maxy = b.bounds
        hit = prep(b)
        out = set()
        for ix in range(math.floor(minx / TILE), math.floor(maxx / TILE) + 1):
            for iy in range(math.floor(miny / TILE), math.floor(maxy / TILE) + 1):
                for pnu in self.cells.get((ix, iy), []):
                    if hit.intersects(self.parcels[pnu]):
                        out.add(pnu)
        return out


to_m = pyproj.Transformer.from_crs(4326, 5179, always_xy=True).transform
area_m2 = lambda g: shapely.transform(g, lambda c: np.column_stack(to_m(c[:, 0], c[:, 1]))).area
TOLERANCE = 0.10                    # 공식 면적 대비 허용 오차
SMALL_RANGE = (300, 20000)          # 공식 면적이 없는 소규모 사업시행구역의 허용 범위(㎡)


def zone_shape(client, cadastre, seed, point, manageNo, code, workers, cap_m2):
    """Union the parcels that carry manageNo, walking out from the seed parcel.
    Stops once the running area passes cap_m2: one notice can cover several zones."""
    cadastre.ensure(box(point['lng'], point['lat'], point['lng'], point['lat']).buffer(TILE / 2).bounds)
    if seed not in cadastre.parcels:
        return {'status': 'seed-missing'}
    included, checked, frontier = {seed}, {seed}, [seed]
    size = {seed: area_m2(cadastre.parcels[seed])}
    member = lambda pnu: any(r['code'] == code and r['manageNo'] == manageNo for r in client.landuse(pnu))
    road = lambda pnu: bool(re.search(r'(도|구|천)$', cadastre.jibun.get(pnu, '')))
    with ThreadPoolExecutor(workers) as pool:
        def check(sources):
            candidates = set()
            for pnu in sources:
                candidates |= cadastre.near(cadastre.parcels[pnu])
            candidates -= checked
            checked.update(candidates)
            ordered = sorted(candidates)
            flags = list(pool.map(member, ordered))
            return [p for p, ok in zip(ordered, flags) if ok], [p for p, ok in zip(ordered, flags) if not ok and road(p)]
        while frontier:
            found, roads = check(frontier)
            # 구역 안을 지나는 도로가 지정에서 빠진 경우가 있어, 구역 필지에 붙은 도로 한 필지는 건너서 본다.
            # 도로 자체는 구역에 넣지 않는다.
            across, _ = check(roads)
            frontier = found + across
            for p in frontier:
                size[p] = area_m2(cadastre.parcels[p])
            included.update(frontier)
            total = sum(size[p] for p in included)
            if len(included) > LIMIT[code] or total > cap_m2:
                return {'status': 'too-large', 'parcels': len(included), 'areaM2': round(total, 1)}
    merged = unary_union([cadastre.parcels[p] for p in included]).buffer(2e-6, join_style=2).buffer(-2e-6, join_style=2)
    if merged.geom_type not in ('Polygon', 'MultiPolygon') or merged.is_empty:
        return {'status': 'invalid-geometry'}
    geometry = json.loads(json.dumps(mapping(merged)), parse_float=lambda v: round(float(v), 7))
    lots = sorted(included)
    return {'status': 'shape', 'geometry': geometry, 'lots': lots, 'areaM2': round(area_m2(merged), 1),
            'sha256': hashlib.sha256(json.dumps(lots).encode()).hexdigest(), 'skipped': sorted(set(lots) & client.failed)}


def verdict(entry, official):
    """Publish a parcel union only if its size agrees with the official zone area."""
    a = entry['areaM2']
    if official:
        return 'shape' if abs(a / official - 1) <= TOLERANCE else 'area-mismatch'
    if entry['code'] == 'UDK300':
        return 'shape' if SMALL_RANGE[0] <= a <= SMALL_RANGE[1] else 'area-mismatch'
    return 'unverified'


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--budget', type=int, default=20000, help='max VWorld calls this run (cached answers are free)')
    ap.add_argument('--workers', type=int, default=1)
    ap.add_argument('--pause', type=float, default=0.5, help='min seconds between VWorld calls')
    ap.add_argument('--seeds-only', action='store_true', help='only read representative parcels (pass 1)')
    args = ap.parse_args()
    src = json.loads((ROOT / 'landuse-targets.json').read_text('utf8'))
    targets = {t['id']: t for t in src['targets']}
    out_file = ROOT / 'landuse-results.json'
    results = json.loads(out_file.read_text('utf8')) if out_file.exists() else {}
    client = Client(args.budget, pause=args.pause)
    cadastre = Cadastre(client)
    day = time.strftime('%Y-%m-%d', time.gmtime(time.time() + 9 * 3600))
    save = lambda: out_file.write_text(json.dumps(results, ensure_ascii=False), 'utf8')
    done = lambda r: r and r.get('status') not in (None, 'pending', 'needs-shape')
    try:
        # Pass 1: one land-use call per project. Settles A links, no-designation and ambiguous cases.
        for i, t in enumerate(src['targets']):
            prior = results.get(t['id'])
            if prior and prior.get('pnu') == t['pnu'] and prior.get('status') != 'pending':
                continue
            rows = [r for r in client.landuse(t['pnu']) if r['code'] == t['code'] and r['manageNo']]
            numbers = sorted({r['manageNo'] for r in rows})
            base = {'id': t['id'], 'pnu': t['pnu'], 'code': t['code'], 'checkedAt': day, 'officialAreaM2': t.get('officialAreaM2')}
            if not numbers:
                results[t['id']] = {**base, 'status': 'none'}
            elif len(numbers) > 1:
                results[t['id']] = {**base, 'status': 'ambiguous', 'manageNos': numbers}
            elif t['code'] == 'UDT100' and numbers[0] in src['zones']:
                results[t['id']] = {**base, 'status': 'vworld', 'manageNo': numbers[0], 'designation': rows[0]['name'], 'keys': src['zones'][numbers[0]]['keys']}
            else:
                results[t['id']] = {**base, 'status': 'needs-shape', 'manageNo': numbers[0], 'designation': rows[0]['name']}
            if i % 50 == 0:
                save()
                print(f'seeds {i + 1}/{len(src["targets"])} calls={client.calls}', flush=True)
        save()
        # Pass 2: parcel walk only where the size can be checked; small sites first, cheapest first.
        if not args.seeds_only:
            claims = {}
            for r in results.values():
                if r.get('manageNo'):
                    claims[r['manageNo']] = claims.get(r['manageNo'], 0) + 1
            queue = [r for r in results.values() if r['status'] in ('needs-shape', 'pending')]
            queue.sort(key=lambda r: (r['code'] != 'UDK300', r.get('officialAreaM2') or 1e9))
            for n, r in enumerate(queue):
                t = targets.get(r['id'])
                if not t:
                    continue
                if claims[r['manageNo']] > 1:
                    results[r['id']] = {**r, 'status': 'shared'}  # 여러 사업이 같은 관리번호: 게시 안 함
                    continue
                official = r.get('officialAreaM2')
                if r['code'] == 'UDT100' and not official:
                    results[r['id']] = {**r, 'status': 'unverified'}
                    continue
                cap = official * (1 + TOLERANCE) * 1.05 if official else SMALL_RANGE[1] * 1.05
                results[r['id']] = {**r, 'status': 'pending'}
                found = zone_shape(client, cadastre, t['pnu'], t['point'], r['manageNo'], r['code'], args.workers, cap)
                entry = {**r, **found}
                if found['status'] == 'shape':
                    g = shape(found['geometry'])
                    inside = g.buffer(TOUCH).contains(shape({'type': 'Point', 'coordinates': [t['point']['lng'], t['point']['lat']]}))
                    entry['status'] = verdict(entry, official) if inside else 'point-outside'
                results[r['id']] = entry
                if n % 10 == 0:
                    save()
                    print(f'shapes {n + 1}/{len(queue)} calls={client.calls}', flush=True)
    except Budget:
        print('호출 한도 또는 인증 오류로 멈췄습니다. 캐시가 남아 있으니 다시 실행하면 이어집니다.', flush=True)
    save()

    links = [dict(id=r['id'], manageNo=r['manageNo'], keys=r['keys'], checkedAt=r['checkedAt'], officialAreaM2=r.get('officialAreaM2'))
             for r in results.values() if r['status'] == 'vworld']
    built = [dict(id=r['id'], code=r['code'], manageNo=r['manageNo'], designation=r['designation'], geometry=r['geometry'],
                  lots=r['lots'], areaM2=r['areaM2'], officialAreaM2=r.get('officialAreaM2'), sha256=r['sha256'],
                  date=r['checkedAt'], method='landuse-parcels')
             for r in results.values() if r['status'] == 'shape']
    (ROOT / 'landuse-geometry.json').write_text(json.dumps({'ledger': src['ledger'], 'links': links, 'shapes': built}, ensure_ascii=False), 'utf8')
    tally = {}
    for r in results.values():
        tally[r['status']] = tally.get(r['status'], 0) + 1
    print('calls', client.calls, 'results', tally, 'links', len(links), 'shapes', len(built), 'skipped parcels', len(client.failed))


if __name__ == '__main__':
    main()
