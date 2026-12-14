"""엘리엇 타점 실데이터 검증용 봉 받기: 바이낸스 공개 자료(data.binance.vision, S3 원본)의 월별 · 일별 zip을 합쳐 JSON으로 저장해요.
   python3 dl.py spot 1d BTCUSDT,ETHUSDT 2019-01      → 현물 일봉 (장세 · 알트 상태용)
   python3 dl.py futures 4h BTCUSDT,ETHUSDT 2020-01   → USDT 무기한 선물 4시간봉
   저장 위치: 환경 변수 EWVAL_RAW (기본 /tmp/ewval/raw). 지난달까지는 월별, 이번 달은 어제까지 일별 파일을 받아요."""
import io, json, os, sys, zipfile, urllib.request, concurrent.futures as cf, datetime as dt
BASE = 'https://s3-ap-northeast-1.amazonaws.com/data.binance.vision/'
OUT = os.environ.get('EWVAL_RAW', '/tmp/ewval/raw')
def months(a, b):
    y, m = a
    while (y, m) <= b:
        yield f'{y}-{m:02d}'; m += 1
        if m == 13: y, m = y + 1, 1
def days(a, b):
    d = a
    while d <= b:
        yield d.isoformat(); d += dt.timedelta(days=1)
def get(url):
    for k in range(4):
        try:
            with urllib.request.urlopen(url, timeout=30) as r: return r.read()
        except urllib.error.HTTPError as e:
            if e.code == 404: return None
        except Exception: pass
    return None
def rows(blob):
    if not blob: return []
    z = zipfile.ZipFile(io.BytesIO(blob)); out = []
    for nm in z.namelist():
        for line in z.read(nm).decode().splitlines():
            p = line.split(',')
            if not p[0].isdigit(): continue
            t = int(p[0]); t = t // 1000 if t > 1e14 else t   # 2025년부터 현물은 마이크로초
            out.append([t, float(p[1]), float(p[2]), float(p[3]), float(p[4]), float(p[5]), float(p[7])])
    return out
def series(kind, sym, tf, m0, m1, d0, d1):
    pre = f'data/{kind}/monthly/klines/{sym}/{tf}/{sym}-{tf}-' if kind == 'spot' else f'data/futures/um/monthly/klines/{sym}/{tf}/{sym}-{tf}-'
    dpre = pre.replace('/monthly/', '/daily/')
    urls = [BASE + pre + m + '.zip' for m in months(m0, m1)] + [BASE + dpre + d + '.zip' for d in days(d0, d1)]
    with cf.ThreadPoolExecutor(16) as ex: blobs = list(ex.map(get, urls))
    R = {}
    for b in blobs:
        for r in rows(b): R[r[0]] = r
    return [R[k] for k in sorted(R)]
if __name__ == '__main__':
    kind, tf = sys.argv[1], sys.argv[2]; syms = sys.argv[3].split(','); os.makedirs(OUT, exist_ok=True)
    today = dt.date.today(); d0 = today.replace(day=1); d1 = today - dt.timedelta(days=1); pm = d0 - dt.timedelta(days=1)
    m0 = tuple(map(int, sys.argv[4].split('-'))); m1 = (pm.year, pm.month)
    for s in syms:
        fn = f'{OUT}/{kind}_{tf}_{s}.json'
        if os.path.exists(fn): continue
        L = series(kind, s, tf, m0, m1, d0, d1)
        json.dump(L, open(fn, 'w')); print(s, len(L), L[0][0] if L else None, L[-1][0] if L else None, flush=True)
