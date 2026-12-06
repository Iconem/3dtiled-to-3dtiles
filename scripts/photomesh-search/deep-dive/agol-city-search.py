"""agol-city-search.py: ArcGIS Online item search in a bbox around each city.
usage: python -I agol-city-search.py <cities.tsv> <out.jsonl> [--q QUERY] [--dlat 0.15] [--dlon 0.25] [--workers 3]
cities.tsv as written by europe-cities.py (cc, name, ascii, lat, lon, pop, admin1).
Writes one JSON line per (city, item) with the item's id, title, type, typeKeywords, url, extent, owner, licence.
Anonymous requests only; resumable (cities already in out.jsonl are skipped).
"""
import sys, json, time, urllib.request, urllib.parse, concurrent.futures as cf, os
a = sys.argv[1:]
src, out = a[0], a[1]
opt = lambda k, d: a[a.index(k)+1] if k in a else d
Q = opt('--q', '(type:"Scene Service" OR type:"3DTiles Service")')
DLAT, DLON, W = float(opt('--dlat', 0.15)), float(opt('--dlon', 0.25)), int(opt('--workers', 3))
def search(bbox, start=1):
    p = {'q': Q, 'bbox': ','.join('%.4f' % v for v in bbox), 'num': 100, 'start': start, 'f': 'json'}
    u = 'https://www.arcgis.com/sharing/rest/search?' + urllib.parse.urlencode(p)
    for i in range(4):
        try:
            return json.load(urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0 (city-search)'}), timeout=60))
        except Exception:
            time.sleep(3 * (i + 1))
    return {'total': -1, 'results': []}
done = set()
if os.path.exists(out):
    for l in open(out, encoding='utf8'):
        try: done.add(json.loads(l)['city'])
        except Exception: pass
cities = [l.rstrip('\n').split('\t') for l in open(src, encoding='utf8') if l.strip()]
todo = [c for c in cities if c[0] + '/' + c[1] not in done]
def job(c):
    lat, lon = float(c[3]), float(c[4])
    b = (lon - DLON, lat - DLAT, lon + DLON, lat + DLAT)
    res, start, total = [], 1, 0
    while start and start <= 400:
        r = search(b, start); total = r.get('total', 0)
        res += r.get('results', [])
        start = r.get('nextStart', -1); start = start if start and start > 0 else None
        time.sleep(0.3)
    return c, total, res
with open(out, 'a', encoding='utf8') as o, cf.ThreadPoolExecutor(W) as ex:
    for c, total, res in ex.map(job, todo):
        key = c[0] + '/' + c[1]
        o.write(json.dumps({'city': key, 'total': total, 'marker': True}) + '\n')
        for r in res:
            o.write(json.dumps({'city': key, **{k: r.get(k) for k in ('id', 'title', 'type', 'typeKeywords', 'url', 'extent', 'owner', 'licenseInfo', 'accessInformation', 'created', 'numViews')}}, ensure_ascii=False) + '\n')
        o.flush()
        print(key, total, file=sys.stderr)
