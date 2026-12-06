"""mea_org_expand.py: for every ArcGIS Online org id seen in probed-ok MEA layers, list the org's public scene / 3D Tiles
items and keep those not yet known or probed (items with an empty extent are missed by bbox search).
usage: python -I mea_org_expand.py out.json probe1.jsonl [probe2.jsonl ...]"""
import sys, os, re, json, time, urllib.request, urllib.parse
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import known
K = known.load()
orgs, probed = set(), set()
for f in sys.argv[2:]:
    for l in open(f, encoding='utf-8'):
        r = json.loads(l); probed.add(known.norm(r.get('url')))
        m = re.search(r'arcgis\.com/(?:tiles/)?([A-Za-z0-9]{16})/arcgis', r.get('url') or '')
        if m and r.get('tested') == 'ok': orgs.add(m.group(1))
out = []
for o in sorted(orgs):
    q = 'orgid:%s (type:"Scene Service" OR type:"3DTiles Service")' % o; s = 1
    while s and s > 0:
        u = 'https://www.arcgis.com/sharing/rest/search?' + urllib.parse.urlencode(dict(q=q, num=100, start=s, f='json'))
        try: d = json.load(urllib.request.urlopen(u, timeout=60))
        except Exception: time.sleep(3); continue
        for it in d.get('results', []):
            kw = [k for k in it['typeKeywords'] if k in ('IntegratedMesh', 'PointCloud', 'GaussianSplat')]
            n = known.norm(it.get('url'))
            if kw and n not in K and n not in probed: out.append(dict(org=o, kw=kw, **{k: it.get(k) for k in ('id', 'title', 'owner', 'url', 'extent', 'created', 'licenseInfo', 'snippet')}))
        s = d.get('nextStart', -1); time.sleep(0.3)
json.dump(out, open(sys.argv[1], 'w', encoding='utf-8'), ensure_ascii=False)
print(len(orgs), 'orgs', len(out), 'new items', file=sys.stderr)
