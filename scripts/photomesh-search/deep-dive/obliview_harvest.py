"""obliview_harvest.py: list the 3D (Cesium tileset) and LiDAR (Potree) layers of an MGGP Aero ObliView deployment.
usage: python -I obliview_harvest.py <viewer base url> [...]   e.g. https://ortofoto.mapa.lodz.pl/
Reads <base>/Data/conf.js, resolves each "rodzaj": "cesium"|"potree" url against the viewer page, and for Potree
reads cloud.js (points, bbox) and the root r.laz to report whether it carries RGB. Prints one JSON line per layer.
Tilesets are only listed here: test them with search2/scripts/probe-3dtiles.mjs."""
import sys, re, json, ssl, urllib.request, urllib.parse, io
CTX = ssl.create_default_context(); CTX.check_hostname = False; CTX.verify_mode = ssl.CERT_NONE
def get(u, t=90):
    return urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0'}), timeout=t, context=CTX).read()
for base in sys.argv[1:]:
    base = base if base.endswith('/') else base + '/'
    try:
        conf = get(base + 'Data/conf.js').decode('utf8', 'replace')
    except Exception as e:
        print(json.dumps({'base': base, 'err': str(e)[:80]})); continue
    for m in re.finditer(r'\{[^{}]*?"url":\s*"([^"]+)"[^{}]*?"rodzaj":\s*"(cesium|potree)"[^{}]*\}', conf):
        blk, url, kind = m.group(0), m.group(1), m.group(2)
        name = (re.search(r'"nazwa":\s*"([^"]*)"', blk) or [None, ''])[1]
        var = (re.search(r'"nazwaZmiennej":\s*"([^"]*)"', blk) or [None, ''])[1]
        a = urllib.parse.urljoin(base + 'index.html', url)
        if url.startswith('../'):
            a = urllib.parse.urljoin(base, url[3:]) if '/Data/' not in urllib.parse.urljoin(base + 'index.html', url) else urllib.parse.urljoin(base + 'index.html', url)
        rec = {'base': base, 'kind': kind, 'name': name, 'var': var, 'url': a}
        if kind == 'potree':
            try:
                c = json.loads(get(a)); rec['points'] = c.get('points'); rec['bbox'] = c.get('tightBoundingBox') or c.get('boundingBox'); rec['attrs'] = c.get('pointAttributes')
                try:
                    import laspy
                    root = a.rsplit('/', 1)[0] + '/' + c.get('octreeDir', 'data') + '/r/r.laz'
                    l = laspy.read(io.BytesIO(get(root)))
                    rec['rgb'] = 'red' in l.point_format.dimension_names and int(len(set(l.red[:2000].tolist()))) > 1
                except Exception as e:
                    rec['rgb'] = 'unknown: ' + str(e)[:60]
            except Exception as e:
                rec['err'] = str(e)[:80]
        print(json.dumps(rec, ensure_ascii=False), flush=True)
