"""i3s-pc-rgb.py: for I3S SceneServer URLs (service or layer), report layerType, RGB attribute presence, lon/lat extent, size.
usage: python -I i3s-pc-rgb.py urls.txt"""
import json, urllib.request, urllib.parse, gzip, sys, math, concurrent.futures as cf
sys.stdout.reconfigure(encoding='utf8')
def get(u):
    if not u.rstrip('/').split('/')[-2] == 'layers': u = u.rstrip('/') + '/layers/0'
    try:
        raw = urllib.request.urlopen(urllib.request.Request(urllib.parse.quote(u, safe=':/%') + '?f=json', headers={'User-Agent': 'Mozilla/5.0'}), timeout=30).read()
        if raw[:2] == b'\x1f\x8b': raw = gzip.decompress(raw)
        d = json.loads(raw)
    except Exception as e: return u, None, str(e)[:60]
    e = (d.get('store') or {}).get('extent') or d.get('fullExtent')
    if isinstance(e, dict):
        wk = (e.get('spatialReference') or {}).get('latestWkid') or (e.get('spatialReference') or {}).get('wkid')
        e = [e['xmin'], e['ymin'], e['xmax'], e['ymax']]
        if wk in (3857, 102100):
            f = lambda x, y: (x / 6378137 * 180 / math.pi, math.degrees(2 * math.atan(math.exp(y / 6378137)) - math.pi / 2))
            e = list(f(e[0], e[1])) + list(f(e[2], e[3]))
    km2 = e and abs(e[2] - e[0]) * 111.32 * math.cos(math.radians((e[1] + e[3]) / 2)) * abs(e[3] - e[1]) * 110.57
    rgb = 'RGB' in [a.get('name') for a in d.get('attributeStorageInfo', [])]
    return u, d.get('layerType'), f"rgb={rgb} ext={[round(x, 3) for x in e] if e else None} km2={km2 and round(km2, 1)} name={d.get('name')}"
urls = [l.strip() for l in open(sys.argv[1], encoding='utf8') if l.strip()]
for u, t, s in cf.ThreadPoolExecutor(6).map(get, urls): print(t, s, u)
