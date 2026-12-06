"""agol-city-scan.py: ArcGIS Online search around the top-N cities of given countries.

usage: python -I agol-city-scan.py <cities15000.txt> <CC,CC,...> <out.jsonl> [topN=50] [halfDeg=0.2]

For each city (GeoNames TSV: name col 2, lat 5, lon 6, country 9, population 15), queries
  https://www.arcgis.com/sharing/rest/search?q=(type:"Scene Service" OR type:"3DTiles Service")&bbox=...
and writes one JSON line per unique item (id, title, type, url, owner, city, cc, typeKeywords, created).
Public anonymous search only; low request rate (one request at a time, small sleep).
"""
import sys, json, time, urllib.request, urllib.parse
src, ccs, out = sys.argv[1], sys.argv[2].split(','), sys.argv[3]
topn = int(sys.argv[4]) if len(sys.argv) > 4 else 50
half = float(sys.argv[5]) if len(sys.argv) > 5 else 0.2
Q = '(type:"Scene Service" OR type:"3DTiles Service" OR type:"Scene Package")'
cities = {}
for line in open(src, encoding='utf8'):
    f = line.rstrip('\n').split('\t')
    if len(f) < 15 or f[8] not in ccs: continue
    cities.setdefault(f[8], []).append((int(f[14] or 0), f[2], float(f[4]), float(f[5])))
seen = set()
try:
    for l in open(out, encoding='utf8'): seen.add(json.loads(l)['id'])
except FileNotFoundError: pass
fo = open(out, 'a', encoding='utf8')
def search(bbox, start=1):
    p = {'q': Q, 'bbox': ','.join('%.4f' % v for v in bbox), 'num': 100, 'start': start, 'f': 'json'}
    u = 'https://www.arcgis.com/sharing/rest/search?' + urllib.parse.urlencode(p)
    for i in range(3):
        try: return json.load(urllib.request.urlopen(u, timeout=60))
        except Exception: time.sleep(3)
    return {'results': [], 'nextStart': -1}
for cc in ccs:
    for pop, name, lat, lon in sorted(cities.get(cc, []), reverse=True)[:topn]:
        start, n = 1, 0
        while start > 0 and start < 1000:
            r = search((lon - half, lat - half, lon + half, lat + half), start)
            for it in r.get('results', []):
                n += 1
                if it['id'] in seen: continue
                seen.add(it['id'])
                fo.write(json.dumps({'id': it['id'], 'title': it.get('title'), 'type': it.get('type'), 'url': it.get('url'),
                    'owner': it.get('owner'), 'city': name, 'cc': cc, 'kw': it.get('typeKeywords'), 'created': it.get('created'),
                    'extent': it.get('extent'), 'access': it.get('access')}, ensure_ascii=False) + '\n')
            start = r.get('nextStart', -1)
            time.sleep(0.2)
        fo.flush()
        print(cc, name, n, file=sys.stderr)
