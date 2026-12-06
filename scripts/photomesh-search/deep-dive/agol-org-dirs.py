"""agol-org-dirs.py: list the hosted scene/3D Tiles services of ArcGIS Online orgs through the public REST directory.
The directory (https://tiles.arcgis.com/tiles/<org>/arcgis/rest/services?f=json, or tiles-eu1/<org>/...) lists every
anonymous hosted tile/scene service of an org, including those whose portal item is not shared (so item search misses them).

usage:
  python -I agol-org-dirs.py collect <out-orgs.tsv> <file>...     collect org ids from URLs in any text/JSON files
         [--bbox minlon,minlat,maxlon,maxlat]  (for JSON item lists with 'extent', keep only items starting in the bbox)
  python -I agol-org-dirs.py list <orgs.tsv> <out.jsonl> [--workers 4]   list services (SceneServer + 3DTilesServer)
"""
import sys, re, json, os, time, urllib.request, concurrent.futures as cf
PAT = [re.compile(r'https?://(tiles\.arcgis\.com)/tiles/([A-Za-z0-9]{16})/arcgis'),
       re.compile(r'https?://(tiles-(?:eu1|ap1)\.arcgis\.com)/([A-Za-z0-9]{16})/arcgis'),
       re.compile(r'https?://(services\d*\.arcgis\.com)/([A-Za-z0-9]{16})/arcgis')]
UA = {'User-Agent': 'Mozilla/5.0 (org-dir)'}
a = sys.argv[1:]


def collect(out, files, bbox):
    orgs = {}
    def add(t):
        for p in PAT:
            for host, org in p.findall(t):
                h = host if host.startswith('tiles') else ''
                if org not in orgs or (h and not orgs[org]):
                    orgs[org] = h
    for f in files:
        txt = open(f, encoding='utf8', errors='replace').read()
        if bbox and f.endswith('.json'):
            try:
                for r in json.loads(txt):
                    e = r.get('extent') or []
                    if len(e) == 2 and bbox[0] < e[0][0] < bbox[2] and bbox[1] < e[0][1] < bbox[3]:
                        add(r.get('url') or '')
                continue
            except Exception:
                pass
        add(txt)
    with open(out, 'w') as o:
        for org, h in orgs.items():
            o.write(f'{org}\t{h}\n')
    print(len(orgs), 'orgs', file=sys.stderr)


def jget(u):
    for i in range(3):
        try:
            return json.load(urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=60))
        except Exception:
            time.sleep(2 * (i + 1))
    return None


def list_org(row):
    org, host = row
    bases = [f'https://{host}/tiles/{org}' if host == 'tiles.arcgis.com' else f'https://{host}/{org}'] if host else \
            [f'https://tiles.arcgis.com/tiles/{org}', f'https://tiles-eu1.arcgis.com/{org}']
    res = []
    for b in bases:
        d = jget(b + '/arcgis/rest/services?f=json')
        if d and d.get('services'):
            for s in d['services']:
                if s.get('type') in ('SceneServer', '3DTilesServer'):
                    url = s.get('url') or f"{b}/arcgis/rest/services/{s['name']}/{s['type']}"
                    res.append({'org': org, 'name': s['name'], 'type': s['type'], 'url': url, 'itemId': s.get('serviceItemId')})
            break
    return org, res


if a[0] == 'collect':
    bb = [float(x) for x in a[a.index('--bbox') + 1].split(',')] if '--bbox' in a else None
    files = [f for i, f in enumerate(a[2:]) if f != '--bbox' and (i == 0 or a[2:][i - 1] != '--bbox')]
    collect(a[1], files, bb)
else:
    W = int(a[a.index('--workers') + 1]) if '--workers' in a else 4
    rows = [l.rstrip('\n').split('\t') for l in open(a[1]) if l.strip()]
    rows = [(r[0], r[1] if len(r) > 1 else '') for r in rows]
    done = set()
    if os.path.exists(a[2]):
        done = {json.loads(l)['org'] for l in open(a[2], encoding='utf8')}
    todo = [r for r in rows if r[0] not in done]
    with open(a[2], 'a', encoding='utf8') as o, cf.ThreadPoolExecutor(W) as ex:
        for org, res in ex.map(list_org, todo):
            o.write(json.dumps({'org': org, 'marker': True, 'n': len(res)}) + '\n')
            for r in res:
                o.write(json.dumps(r, ensure_ascii=False) + '\n')
            o.flush()
