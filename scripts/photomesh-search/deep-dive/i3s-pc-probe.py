"""i3s-pc-probe.py: test I3S PointCloud SceneServer layers anonymously: access, CORS, RGB attribute, point count, extent.

usage: python -I i3s-pc-probe.py <items.json> <out.jsonl>    (items: JSON array of {url, title, owner, ...})
Keeps input fields, adds: tested, cors, rgb, points, wkid, error. Parallel 6, no credentials.
"""
import sys, json, urllib.request, urllib.parse, concurrent.futures as cf, ssl, gzip
CTX = ssl.create_default_context(); CTX.check_hostname = False; CTX.verify_mode = ssl.CERT_NONE
H = {'User-Agent': 'Mozilla/5.0 (i3s-probe)', 'Origin': 'https://example.org'}
def jget(u):
    u = urllib.parse.quote(u, safe=":/?&=%~+,;@!$()*#")
    r = urllib.request.urlopen(urllib.request.Request(u, headers=H), timeout=40, context=CTX)
    d = r.read()
    if d[:2] == b'\x1f\x8b': d = gzip.decompress(d)
    return r.headers.get('access-control-allow-origin'), json.loads(d.decode('utf8', 'replace'))
def probe(x):
    base = x['url'].split('?')[0].rstrip('/')
    if '/layers/' not in base: base += '/layers/0'
    o = dict(x)
    try:
        acao, lj = jget(base + '?f=json')
        if 'error' in lj: o['tested'] = 'fail:' + str(lj['error'].get('message')); return o
        names = [a.get('name') for a in lj.get('attributeStorageInfo') or []]
        o.update(layer=base, cors=bool(acao), rgb='RGB' in names, attrs=names[:12], layerType=lj.get('layerType'),
                 points=(lj.get('store') or {}).get('index', {}).get('totalPointCount') or None,
                 wkid=(lj.get('spatialReference') or {}).get('latestWkid') or (lj.get('spatialReference') or {}).get('wkid'))
        acao2, np = jget(base + '/nodepages/0?f=json')
        o['tested'] = 'ok' if 'error' not in np else 'fail:nodepages ' + str(np['error'].get('message'))
    except Exception as e:
        o['tested'] = 'fail:' + type(e).__name__ + ' ' + str(e)[:80]
    return o
items = json.load(open(sys.argv[1], encoding='utf8'))
with open(sys.argv[2], 'w', encoding='utf8') as fo, cf.ThreadPoolExecutor(6) as ex:
    for o in ex.map(probe, items):
        fo.write(json.dumps(o, ensure_ascii=False) + '\n')
