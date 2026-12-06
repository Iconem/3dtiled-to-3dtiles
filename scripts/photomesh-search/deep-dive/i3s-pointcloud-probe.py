"""i3s-pointcloud-probe.py: test I3S PointCloud scene layers: anonymous access, CORS, RGB attribute, extent.
usage: python -I i3s-pointcloud-probe.py <in.tsv> <out.jsonl> [--workers 4]
in.tsv: URL in column 1, or in column 2 (as written by agol-filter.py). Resumable (skips URLs already in out.jsonl).
Output: one JSON line per layer: cors, layerType, rgb, attrs, wkid, approxKm2, lon, lat, version, tested.
"""
import sys, json, math, os, ssl, gzip, urllib.request, urllib.parse, concurrent.futures as cf

CTX = ssl.create_default_context()
UA = {'User-Agent': 'Mozilla/5.0 (pc-probe)', 'Origin': 'https://example.org'}
a = sys.argv[1:]
W = int(a[a.index('--workers') + 1]) if '--workers' in a else 4


def get(u):
    u = urllib.parse.quote(u, safe=':/?&=%~+,;@!$()*#')
    r = urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=40, context=CTX)
    d = r.read()
    if d[:2] == b'\x1f\x8b':
        d = gzip.decompress(d)
    return r.headers.get('Access-Control-Allow-Origin'), json.loads(d.decode('utf8', 'replace'))


def km2(e, wkid):
    x0, y0, x1, y1 = e
    if abs(x0) <= 180 and abs(x1) <= 180 and abs(y0) <= 90 and abs(y1) <= 90:
        return abs(x1 - x0) * 111.32 * math.cos(math.radians((y0 + y1) / 2)) * abs(y1 - y0) * 110.57, ((x0 + x1) / 2, (y0 + y1) / 2)
    if wkid in (3857, 102100):
        lat = math.degrees(2 * math.atan(math.exp((y0 + y1) / 2 / 6378137)) - math.pi / 2)
        lon = math.degrees((x0 + x1) / 2 / 6378137)
        return abs(x1 - x0) * abs(y1 - y0) * math.cos(math.radians(lat)) ** 2 / 1e6, (lon, lat)
    return abs(x1 - x0) * abs(y1 - y0) / 1e6, None


def probe(u):
    base = u.split('?')[0].rstrip('/')
    if '/layers/' not in base:
        base += '/layers/0'
    o = {'url': base, 'format': 'i3s'}
    try:
        cors, j = get(base + '?f=json')
    except Exception as e:
        return dict(o, tested='fail:' + str(e)[:80])
    if 'error' in j:
        return dict(o, tested='fail:' + str(j['error'].get('message') or j['error'].get('code')))
    attrs = [s.get('name') or s.get('key') for s in j.get('attributeStorageInfo', [])]
    ext = (j.get('store') or {}).get('extent') or []
    sr = j.get('spatialReference') or {}
    wkid = sr.get('latestWkid') or sr.get('wkid')
    area, c = km2(ext, wkid) if len(ext) == 4 else (None, None)
    return dict(o, cors=bool(cors), layerType=j.get('layerType'), name=j.get('name'),
                rgb=any(str(x).upper() in ('RGB', 'COLOR') for x in attrs), attrs=attrs, wkid=wkid,
                approxKm2=round(area, 3) if area else None, lon=c and round(c[0], 5), lat=c and round(c[1], 5),
                version=(j.get('store') or {}).get('version'), tested='ok')


src, out = a[0], a[1]
urls = []
for l in open(src, encoding='utf8'):
    f = l.rstrip('\n').split('\t')
    if f and f[0]:
        urls.append(f[0] if f[0].startswith('http') else f[1])
done = set()
if os.path.exists(out):
    done = {json.loads(l)['src'] for l in open(out, encoding='utf8') if l.strip()}
todo = [u for u in urls if u not in done]
with open(out, 'a', encoding='utf8') as o, cf.ThreadPoolExecutor(W) as ex:
    for u, r in zip(todo, ex.map(probe, todo)):
        o.write(json.dumps(dict(r, src=u), ensure_ascii=False) + '\n')
        o.flush()
