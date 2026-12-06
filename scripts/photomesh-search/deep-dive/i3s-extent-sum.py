"""i3s-extent-sum.py: fetch I3S layer JSON for a list of SceneServer layer URLs and summarise extents per name group.
usage: python -I i3s-extent-sum.py urls.txt   (one .../SceneServer/layers/0 per line). Handles gzip and Web Mercator."""
import json, urllib.request, urllib.parse, math, gzip, sys, re, concurrent.futures as cf
sys.stdout.reconfigure(encoding='utf8')
urls = [l.strip() for l in open(sys.argv[1], encoding='utf8') if l.strip()]
def get(u):
    try:
        raw = urllib.request.urlopen(urllib.request.Request(urllib.parse.quote(u, safe=':/%') + '?f=json', headers={'User-Agent': 'Mozilla/5.0'}), timeout=30).read()
        if raw[:2] == b'\x1f\x8b': raw = gzip.decompress(raw)
        return u, json.loads(raw)
    except Exception as e: return u, {'_err': str(e)}
def ll(x, y, wk):
    if wk in (3857, 102100): return x / 6378137 * 180 / math.pi, math.degrees(2 * math.atan(math.exp(y / 6378137)) - math.pi / 2)
    return x, y
groups = {}
for u, d in cf.ThreadPoolExecutor(6).map(get, urls):
    ext = d.get('fullExtent') or (d.get('store') or {}).get('extent')
    if isinstance(ext, list) and len(ext) == 4: ext = {'xmin': ext[0], 'ymin': ext[1], 'xmax': ext[2], 'ymax': ext[3], 'spatialReference': (d.get('store') or {}).get('extentSR') or {'wkid': 4326}}
    if not isinstance(ext, dict): print('noext', u, d.get('_err', '')[:60]); continue
    wk = (ext.get('spatialReference') or {}).get('latestWkid') or (ext.get('spatialReference') or {}).get('wkid')
    a = ll(ext['xmin'], ext['ymin'], wk); b = ll(ext['xmax'], ext['ymax'], wk)
    km2 = abs(b[0] - a[0]) * 111.32 * math.cos(math.radians((a[1] + b[1]) / 2)) * abs(b[1] - a[1]) * 110.57
    name = u.split('/services/')[1].split('/')[0]
    g = re.sub(r'(_WSL)?\d+.*$', '', name) or name
    groups.setdefault(g, []).append((km2, a, b, d.get('layerType')))
for g, v in sorted(groups.items()):
    xs = [p[1][0] for p in v] + [p[2][0] for p in v]; ys = [p[1][1] for p in v] + [p[2][1] for p in v]
    print(f'{g}\tn={len(v)}\tsumKm2={sum(p[0] for p in v):.1f}\tbbox={min(xs):.3f},{min(ys):.3f},{max(xs):.3f},{max(ys):.3f}\t{v[0][3]}')
