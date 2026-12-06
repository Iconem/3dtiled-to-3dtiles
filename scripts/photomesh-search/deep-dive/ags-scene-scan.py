"""ags-scene-scan.py: list SceneServer services on self-hosted ArcGIS Enterprise servers.
usage: python -I ags-scene-scan.py <https://host/arcgis/rest/services> [...]
Walks the folders (one level of nesting, as ArcGIS has), prints every SceneServer with its layer types
(IntegratedMesh, PointCloud, 3DObject, Building...) and the total service count. Anonymous GETs, ~0.3 s apart.
"""
import sys, json, time, urllib.request, ssl
ctx = ssl.create_default_context(); ctx.check_hostname = False; ctx.verify_mode = ssl.CERT_NONE
def get(u):
    time.sleep(0.3)
    req = urllib.request.Request(u + ('&' if '?' in u else '?') + 'f=json', headers={'User-Agent': 'scene-scan/1.0'})
    return json.loads(urllib.request.urlopen(req, timeout=25, context=ctx).read())
for base in sys.argv[1:]:
    base = base.rstrip('/')
    try: root = get(base)
    except Exception as e: print(base, 'ERROR', str(e)[:80]); continue
    if 'error' in root: print(base, 'ERROR', root['error']); continue
    services = list(root.get('services', []))
    for f in root.get('folders', []):
        try: services += get(base + '/' + f).get('services', [])
        except Exception as e: print('  folder', f, 'error', str(e)[:60])
    scenes = [s for s in services if s.get('type') == 'SceneServer']
    print(base, 'services', len(services), 'scene', len(scenes))
    for s in scenes:
        u = base + '/' + s['name'] + '/SceneServer'
        try:
            d = get(u); print('  ', u, [(l.get('layerType'), l.get('name')) for l in d.get('layers', [])][:4])
        except Exception as e: print('  ', u, 'error', str(e)[:60])
