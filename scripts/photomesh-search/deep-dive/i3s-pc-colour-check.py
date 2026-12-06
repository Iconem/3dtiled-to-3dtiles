"""i3s-pc-colour-check.py: check that an I3S PointCloud layer really carries colour (not a constant RGB attribute)
and report node count and total points from its node pages.
usage: python -I i3s-pc-colour-check.py <url> [...]      (SceneServer or .../layers/N URLs)
Samples the RGB attribute of up to 3 leaf-ish nodes; prints JSON per layer: nodes, points, rgbDistinct, rgbSample.
"""
import sys, json, ssl, gzip, urllib.request, urllib.parse

sys.stdout.reconfigure(encoding='utf-8')
CTX = ssl.create_default_context()
UA = {'User-Agent': 'Mozilla/5.0 (pc-colour-check)', 'Origin': 'https://example.org'}


def raw(u):
    u = urllib.parse.quote(u, safe=':/?&=%~+,;@!$()*#')
    d = urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=60, context=CTX).read()
    return gzip.decompress(d) if d[:2] == b'\x1f\x8b' else d


def jget(u):
    return json.loads(raw(u).decode('utf8', 'replace'))


def check(url):
    base = url.split('?')[0].rstrip('/')
    if '/layers/' not in base:
        base += '/layers/0'
    lay = jget(base + '?f=json')
    key = next((str(s.get('key')) for s in lay.get('attributeStorageInfo', []) if str(s.get('name')).upper() == 'RGB'), None)
    per = (lay.get('store') or {}).get('index', {}).get('nodesPerPage') or (lay.get('store') or {}).get('nodesPerPage') or 64
    nodes, page = [], 0
    while page < 400:
        try:
            p = jget('%s/nodepages/%d' % (base, page))
        except Exception:
            break
        nodes += p.get('nodes', [])
        if len(p.get('nodes', [])) < per:
            break
        page += 1
    pts = sum(int(n.get('vertexCount') or n.get('pointCount') or 0) for n in nodes)
    leaves = [n for n in nodes if not n.get('children')] or nodes
    sample = [leaves[len(leaves) // 4], leaves[len(leaves) // 2], leaves[-1]] if leaves else []
    distinct, first = set(), None
    for n in sample:
        try:
            b = raw('%s/nodes/%s/attributes/%s/0' % (base, n.get('index', n.get('resourceId')), key))
            trip = [tuple(b[i:i + 3]) for i in range(0, min(len(b), 30000) - 2, 3)]
            distinct |= set(trip)
            first = first or trip[:3]
        except Exception as e:
            first = first or str(e)[:60]
    return {'url': base, 'name': lay.get('name'), 'nodes': len(nodes), 'nodePagesTruncated': page >= 400,
            'points': pts, 'rgbKey': key, 'rgbDistinct': len(distinct), 'rgbSample': first}


for u in sys.argv[1:]:
    try:
        print(json.dumps(check(u), ensure_ascii=False))
    except Exception as e:
        print(json.dumps({'url': u, 'error': str(e)[:100]}))
