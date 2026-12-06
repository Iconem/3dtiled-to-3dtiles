"""agol-text-search.py: ArcGIS Online text search (no bbox) for scene/3D Tiles services, one query per term.
Complements the bbox harvest, which misses items whose extent is empty or global (e.g. Riga's org).
usage: python -I agol-text-search.py terms.txt out.jsonl [--orgs]   terms: one per line; with --orgs each line is an orgid
Writes {term,id,title,type,kw,url,owner,orgid?} for IntegratedMesh / PointCloud / GaussianSplat / 3DTiles items. Anonymous, ~1 req/s."""
import sys, json, time, urllib.request, urllib.parse
sys.stdout.reconfigure(encoding="utf8", errors="replace")
a = sys.argv[1:]; orgs = '--orgs' in a
terms = [l.strip() for l in open(a[0], encoding='utf8') if l.strip() and not l.startswith('#')]
KW = ('IntegratedMesh', 'PointCloud', 'GaussianSplat', '3DTiles Service', '3D Tiles')
def search(q, start):
    u = 'https://www.arcgis.com/sharing/rest/search?' + urllib.parse.urlencode({'q': q, 'num': 100, 'start': start, 'f': 'json'})
    for i in range(3):
        try: return json.load(urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0 (text-search)'}), timeout=60))
        except Exception: time.sleep(3 * (i + 1))
    return {'results': [], 'nextStart': -1}
with open(a[1], 'a', encoding='utf8') as o:
    for t in terms:
        q = (f'orgid:{t}' if orgs else f'"{t}"') + ' AND (type:"Scene Service" OR type:"3DTiles Service")'
        start, n = 1, 0
        while start > 0 and start < 1000:
            d = search(q, start); time.sleep(0.8)
            for r in d.get('results', []):
                kw = [k for k in r.get('typeKeywords') or [] if k in KW] or (['3DTiles'] if r.get('type') == '3DTiles Service' else [])
                if not kw: continue
                n += 1
                o.write(json.dumps({'term': t, 'id': r['id'], 'title': r.get('title'), 'type': r.get('type'), 'kw': kw, 'url': r.get('url'), 'owner': r.get('owner'), 'access': r.get('access'), 'extent': r.get('extent')}, ensure_ascii=False) + '\n')
            start = d.get('nextStart', -1)
        print(t, n, flush=True)
