"""crawl_hits.py: list mesh / point-cloud / splat scene layers from ags_crawl output that are not already known.
usage: python -I crawl_hits.py crawl.jsonl known1.txt [found.json ...]"""
import sys, json, re
known = set()
for f in sys.argv[2:]:
    if f.endswith('.txt'): known |= {l.strip().rstrip('/') for l in open(f, encoding='utf8')}
    else: known |= {r['url'].rstrip('/') for r in json.load(open(f, encoding='utf8'))}
norm = lambda u: re.sub(r'/layers/\d+$', '', (u or '').rstrip('/')).lower().replace('http://', 'https://')
kn = {norm(u) for u in known}
seen = set()
for l in open(sys.argv[1], encoding='utf8'):
    r = json.loads(l)
    if r.get('layers'):
        lt = [x['layerType'] for x in r['layers']]
        if not set(lt) & {'IntegratedMesh', 'PointCloud'}: continue
        tag = 'S ' + '/'.join(lt)
    elif r.get('portal'):
        if not set(r.get('kw') or []) & {'IntegratedMesh', 'PointCloud', 'GaussianSplat'}: continue
        tag = 'P ' + '/'.join(r['kw']) + ' ' + (r.get('type') or '')
    else: continue
    u = norm(r['url'])
    if u in seen or u in kn: continue
    seen.add(u)
    print(tag, r['url'], '|', r.get('title') or '')
