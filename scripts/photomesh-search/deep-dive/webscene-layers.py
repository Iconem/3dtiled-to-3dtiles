"""webscene-layers.py: read the item data of ArcGIS Online Web Scenes and list operational layer URLs
(SceneServer / 3D Tiles / point cloud) that are NOT hosted on *.arcgis.com, i.e. pointing at other servers.
usage: python -I webscene-layers.py <webscenes.jsonl> <out.tsv>"""
import sys, json, urllib.request, concurrent.futures as cf, re
items = [json.loads(l) for l in open(sys.argv[1], encoding='utf8')]
def urls(o):
    if isinstance(o, dict):
        for k, v in o.items():
            if k == 'url' and isinstance(v, str): yield v, o.get('layerType', ''), o.get('title', '')
            else: yield from urls(v)
    elif isinstance(o, list):
        for x in o: yield from urls(x)
def one(it):
    try:
        d = json.load(urllib.request.urlopen('https://www.arcgis.com/sharing/rest/content/items/%s/data?f=json' % it['id'], timeout=40))
        return [(u, t, ti, it['id'], it.get('title', '')) for u, t, ti in urls(d.get('operationalLayers', []))]
    except Exception: return []
with open(sys.argv[2], 'w', encoding='utf8') as fo, cf.ThreadPoolExecutor(6) as ex:
    for res in ex.map(one, items):
        for u, t, ti, iid, st in res:
            if re.search(r'arcgis\.com', u, re.I): continue
            if not re.search(r'SceneServer|tileset|3dtiles|\.json|copc|ept', u, re.I) and t not in ('IntegratedMeshLayer', 'PointCloudLayer', 'IntegratedMesh3DTilesLayer', 'ArcGISSceneServiceLayer'): continue
            fo.write('\t'.join([u, t, ti or '', iid, st or '']) + '\n')
