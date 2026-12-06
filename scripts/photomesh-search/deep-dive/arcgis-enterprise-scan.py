"""arcgis-enterprise-scan.py: guess self-hosted ArcGIS Enterprise portals/servers on given domains and list
their public Scene Services (IntegratedMesh / PointCloud / 3DObject...).
usage: python -I arcgis-enterprise-scan.py domains.txt [prefix,prefix,...] [skip-hosts.txt] > out.tsv
domains.txt: one base domain per line (e.g. karlsruhe.de). Host prefixes and paths tried are listed below.
Anonymous GETs only, sequential per host, short timeouts. Output TSV: host, path, kind, title/name, url, keywords.
"""
import sys, io, json, urllib.request, ssl, socket, concurrent.futures as cf
sys.stdout.reconfigure(encoding="utf-8"); sys.stderr.reconfigure(encoding="utf-8")
PREFIXES = ['geoportal', 'gis', 'geo', 'maps', 'karten', 'arcgis', 'portal', 'gisportal', 'geodaten', 'geoinfo', 'www.geoportal', 'stadtplan', '3d']
PORTALS = ['portal', 'arcgis', 'ps', 'gisportal', 'portal/home/..']
SERVERS = ['server', 'arcgis', 'ags', 'gis']
ctx = ssl.create_default_context(); ctx.check_hostname = False; ctx.verify_mode = ssl.CERT_NONE
def get(u, t=10):
    try:
        r = urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0'}), timeout=t, context=ctx)
        return json.loads(r.read(3_000_000))
    except Exception:
        return None
def resolves(h):
    try: socket.getaddrinfo(h, 443); return True
    except Exception: return False
def scan(host):
    out = []
    for p in ['portal', 'arcgis', 'ps', 'gisportal', 'ps05', 'portal1']:
        d = get(f'https://{host}/{p}/sharing/rest/search?q=type:%22Scene%20Service%22%20OR%20type:%223DTiles%20Service%22&num=100&f=json')
        if d and 'results' in d:
            out.append((host, p, 'portal', 'TOTAL', str(d.get('total')), ''))
            res, nxt = list(d['results']), d.get('nextStart', -1)
            while nxt and nxt > 0 and len(res) < 1000:
                dd = get(f'https://{host}/{p}/sharing/rest/search?q=type:%22Scene%20Service%22%20OR%20type:%223DTiles%20Service%22&num=100&start={nxt}&f=json') or {}
                res += dd.get('results', []); nxt = dd.get('nextStart', -1)
            for r in res:
                kw = ','.join(k for k in r.get('typeKeywords', []) if k in ('IntegratedMesh', 'PointCloud', '3DObject', 'Building', 'Point', '3DTiles'))
                out.append((host, p, r['type'], r['title'], r.get('url') or '', kw))
    for p in ['server', 'arcgis', 'ags', 'gis', 'ags05', 'ags04']:
        d = get(f'https://{host}/{p}/rest/services?f=json')
        if d and ('folders' in d or 'services' in d):
            out.append((host, p, 'server', 'FOLDERS', ' '.join(d.get('folders', [])), ''))
            for f in [''] + d.get('folders', [])[:60]:
                dd = d if f == '' else get(f'https://{host}/{p}/rest/services/{f}?f=json')
                for s in (dd or {}).get('services', []):
                    if s['type'] == 'SceneServer':
                        out.append((host, p, 'SceneServer', s['name'], f'https://{host}/{p}/rest/services/{s["name"]}/SceneServer', ''))
    return out
if len(sys.argv) > 2: PREFIXES = sys.argv[2].split(',')
doms = [l.strip() for l in open(sys.argv[1]) if l.strip() and not l.startswith('#')]
hosts = [f'{pre}.{d}' for d in doms for pre in PREFIXES]
with cf.ThreadPoolExecutor(32) as ex:
    hosts = [h for h, ok in zip(hosts, ex.map(resolves, hosts)) if ok]
print(f'# {len(hosts)} resolving hosts', file=sys.stderr)
skip = set(l.strip() for l in open(sys.argv[3])) if len(sys.argv) > 3 else set()
hosts = [h for h in hosts if h not in skip]
with cf.ThreadPoolExecutor(24) as ex:
    futs = {ex.submit(scan, h): h for h in hosts}
    for f in cf.as_completed(futs):
        print('#done', futs[f], file=sys.stderr, flush=True)
        for row in f.result(): print('	'.join(row), flush=True)
