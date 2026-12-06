"""known.py: helper - load every known URL (known-urls.txt, search2 found.json, photomesh-world.json, search3 parts)
and normalise ArcGIS/3D Tiles URLs to a comparable key. import from other scripts or run: python -I known.py <url>..."""
import json, re, os, glob, sys
D = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
def norm(u):
    u = (u or '').strip().lower().split('?')[0].split('#')[0].rstrip('/')
    u = re.sub(r'^https?://', '', u)
    u = re.sub(r'/layers/\d+$', '', u)
    u = re.sub(r'/(tileset\.json|3dtiles/tileset\.json)$', '', u)
    u = u.replace('tiles-ap1.arcgis.com', 'tiles.arcgis.com').replace('tiles-eu1.arcgis.com', 'tiles.arcgis.com')
    u = re.sub(r'services\d*\.arcgis\.com', 'services.arcgis.com', u)
    m = re.search(r'arcgis\.com/(?:tiles/)?([a-z0-9]+)/arcgis/rest/services/([^/]+)/(sceneserver|3dtilesserver)', u)
    if m: return 'agol:%s/%s' % (m.group(1), m.group(2))
    return u
def load():
    k = set()
    for l in open(os.path.join(D, 'known-urls.txt'), encoding='utf8'): k.add(norm(l.split()[0] if l.strip() else ''))
    for f in ['search2/found.json', 'photomesh-world.json'] + glob.glob(os.path.join(D, 'search3/parts/*.json')):
        try:
            for r in json.load(open(os.path.join(D, f), encoding='utf8')): k.add(norm(r.get('url')))
        except Exception: pass
    k.discard(''); return k
if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf8'); K = load()
    for u in sys.argv[1:]: print(norm(u) in K, u)
