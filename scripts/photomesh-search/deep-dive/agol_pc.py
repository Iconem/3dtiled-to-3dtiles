"""agol_pc.py: list all public ArcGIS Online point-cloud scene services whose extent lies in a bbox, then read each
layer's I3S metadata (RGB attribute present?, point count, extent). usage: python -I agol_pc.py out.jsonl [bbox=-170,-56,-30,72] [cities.tsv] [min_km2=3] [max_dist_km=40]
Items are cached in out.jsonl.items.json; only items >= min_km2 whose centre is within max_dist_km of a listed city are probed."""
import sys, gzip, json, urllib.request, urllib.error, urllib.parse, concurrent.futures as cf, time, math
BB = [float(v) for v in (sys.argv[2] if len(sys.argv) > 2 else '-170,-56,-30,72').split(',')]
def g(u, t=40):
    for i in range(3):
        try:
            b = urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0'}), timeout=t).read()
            if b[:2] == bytes([31, 139]): b = gzip.decompress(b)
            return json.loads(b.decode('utf8', 'replace'))
        except urllib.error.HTTPError as e: return {'_err': 'http %s' % e.code}
        except Exception as e: err = e; time.sleep(2)
    return {'_err': str(err)[:80]}
import os
CACHE = sys.argv[1] + '.items.json'
items, start = ({}, 1)
if os.path.exists(CACHE): items = json.load(open(CACHE, encoding='utf8'))
for order in (() if items else ('asc', 'desc')):
    start = 1
    while 0 < start <= 9901:
        p = {'q': 'type:"Scene Service" typekeywords:"PointCloud"', 'bbox': ','.join(map(str, BB)), 'num': 100, 'start': start, 'f': 'json', 'sortField': 'created', 'sortOrder': order}
        d = g('https://www.arcgis.com/sharing/rest/search?' + urllib.parse.urlencode(p))
        for r in d.get('results', []):
            e = r.get('extent') or []
            if e and BB[0] <= e[0][0] and e[1][0] <= BB[2] and BB[1] <= e[0][1] and e[1][1] <= BB[3]:
                items[r['id']] = r
        start = d.get('nextStart', -1)
json.dump(items, open(CACHE, 'w', encoding='utf8'))
print('items', len(items), file=sys.stderr)
def km2(e):
    lat = (e[0][1] + e[1][1]) / 2
    return abs(e[1][0] - e[0][0]) * 111.32 * math.cos(math.radians(lat)) * abs(e[1][1] - e[0][1]) * 110.57
if len(sys.argv) > 3:
    cities = [(float(l.split('	')[2]), float(l.split('	')[3])) for l in open(sys.argv[3], encoding='utf8') if l.strip()]
    mink = float(sys.argv[4]) if len(sys.argv) > 4 else 3; maxd = float(sys.argv[5]) if len(sys.argv) > 5 else 40
    def near(e):
        cx, cy = (e[0][0] + e[1][0]) / 2, (e[0][1] + e[1][1]) / 2
        return any(math.hypot((cx - lo) * 111.32 * math.cos(math.radians(la)), (cy - la) * 110.57) <= maxd for la, lo in cities)
    items = {k: r for k, r in items.items() if km2(r['extent']) >= mink and near(r['extent'])}
    print('filtered', len(items), file=sys.stderr)
def probe(r):
    u = (r.get('url') or '').rstrip('/')
    o = {k: r.get(k) for k in ('id', 'title', 'owner', 'url', 'extent', 'licenseInfo', 'accessInformation', 'created')}
    if '/layers/' not in u: u += '/layers/0'
    lj = g(u + '?f=json')
    if '_err' in lj or 'error' in lj: o['tested'] = 'fail:' + str(lj.get('_err') or lj.get('error'))[:60]; return o
    o['layer'] = u
    o['attrs'] = [a.get('name') for a in lj.get('attributeStorageInfo') or []]
    o['rgb'] = any(a.upper() == 'RGB' for a in o['attrs'])
    o['points'] = (lj.get('pointCount') or (lj.get('store') or {}).get('extent'))
    o['wkid'] = (lj.get('spatialReference') or {}).get('wkid')
    e = r.get('extent'); lat = (e[0][1] + e[1][1]) / 2
    o['km2'] = round(abs(e[1][0] - e[0][0]) * 111.32 * math.cos(math.radians(lat)) * abs(e[1][1] - e[0][1]) * 110.57, 2)
    o['tested'] = 'ok'
    return o
with open(sys.argv[1], 'w', encoding='utf8') as f, cf.ThreadPoolExecutor(8) as ex:
    for o in ex.map(probe, items.values()): f.write(json.dumps(o, ensure_ascii=False) + '\n')
