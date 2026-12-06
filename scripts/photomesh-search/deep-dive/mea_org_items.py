"""mea_org_items.py: list public ArcGIS Online scene / 3D Tiles items of an organisation id or owner.
usage: python -I mea_org_items.py <orgid:XXXX | owner:name> out.json"""
import sys, json, urllib.request, urllib.parse
q = '%s (type:"Scene Service" OR type:"3DTiles Service")' % sys.argv[1]
items, s = [], 1
while s and s > 0:
    u = 'https://www.arcgis.com/sharing/rest/search?' + urllib.parse.urlencode(dict(q=q, num=100, start=s, f='json'))
    d = json.load(urllib.request.urlopen(u, timeout=60)); items += d.get('results', []); s = d.get('nextStart', -1)
json.dump(items, open(sys.argv[2], 'w', encoding='utf-8'), ensure_ascii=False)
sys.stdout.reconfigure(encoding='utf-8')
for r in items:
    kw = [k for k in r['typeKeywords'] if k in ('IntegratedMesh', 'PointCloud', '3DObject', 'Gaussian Splat', 'GaussianSplat', 'Building')]
    print(r['type'], '|', r['owner'], '|', r['title'], '|', kw, '|', r.get('url'), '|', r.get('extent'))
