"""agol-webscene-layers.py: search ArcGIS Online Web Scenes by text term and list the IntegratedMesh / PointCloud /
3D Tiles / Gaussian-splat layers they reference (finds services whose own items are untitled or have no extent).
usage: python -I agol-webscene-layers.py terms.txt out.jsonl [--max 60]   (anonymous, ~1 req/s)"""
import sys, json, time, urllib.request, urllib.parse
sys.stdout.reconfigure(encoding='utf8', errors='replace')
a = sys.argv[1:]; MAX = int(a[a.index('--max') + 1]) if '--max' in a else 60
def j(u):
    for i in range(3):
        try: return json.load(urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0 (scene-search)'}), timeout=60))
        except Exception: time.sleep(2 * (i + 1))
    return {}
WANT = ('IntegratedMeshLayer', 'PointCloudLayer', 'IntegratedMesh3DTilesLayer', 'GaussianSplatLayer', 'OGC3DTilesLayer')
seen = set()
with open(a[1], 'a', encoding='utf8') as o:
    for t in [l.strip() for l in open(a[0], encoding='utf8') if l.strip()]:
        d = j('https://www.arcgis.com/sharing/rest/search?' + urllib.parse.urlencode({'q': f'"{t}" type:"Web Scene"', 'num': MAX, 'f': 'json', 'sortField': 'numViews', 'sortOrder': 'desc'}))
        n = 0
        for it in d.get('results', []):
            if it['id'] in seen: continue
            seen.add(it['id'])
            data = j(f'https://www.arcgis.com/sharing/rest/content/items/{it["id"]}/data?f=json'); time.sleep(0.5)
            def walk(ls):
                global n
                for l in ls or []:
                    if l.get('layerType') in WANT and l.get('url'):
                        n += 1
                        o.write(json.dumps({'term': t, 'scene': it['id'], 'sceneTitle': it.get('title'), 'owner': it.get('owner'), 'layerType': l['layerType'], 'title': l.get('title'), 'url': l['url']}, ensure_ascii=False) + '\n')
                    walk(l.get('layers'))
            walk(data.get('operationalLayers'))
        print(t, len(d.get('results', [])), n, flush=True)
