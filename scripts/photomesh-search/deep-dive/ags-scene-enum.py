"""ags-scene-enum.py: list SceneServer services on ArcGIS Server hosts (folders walked one level) and report each layer's type,
textures, extent. usage: python -I ags-scene-enum.py <rest services root>...   e.g. https://host/arcgis/rest/services"""
import sys, json, urllib.request, urllib.parse, ssl, gzip, concurrent.futures as cf
CTX = ssl.create_default_context(); CTX.check_hostname = False; CTX.verify_mode = ssl.CERT_NONE
H = {'User-Agent': 'Mozilla/5.0 (ags-enum)', 'Origin': 'https://example.org'}
sys.stdout.reconfigure(encoding='utf8')
def j(u):
    u = urllib.parse.quote(u, safe=':/?&=%~+,;@!$()*#')
    r = urllib.request.urlopen(urllib.request.Request(u, headers=H), timeout=40, context=CTX); d = r.read()
    return r.headers.get('access-control-allow-origin'), json.loads(gzip.decompress(d) if d[:2] == b'\x1f\x8b' else d)
def services(root):
    out = []
    try: _, d = j(root + '?f=json')
    except Exception as e: print('ERR', root, e); return out
    out += [s for s in d.get('services', []) if s.get('type') == 'SceneServer']
    for f in d.get('folders', []):
        try: _, fd = j(root + '/' + f + '?f=json'); out += [s for s in fd.get('services', []) if s.get('type') == 'SceneServer']
        except Exception: pass
    return [(root, s['name']) for s in out]
def layer(rs):
    root, name = rs; u = '%s/%s/SceneServer/layers/0' % (root, name)
    try:
        acao, l = j(u + '?f=json')
        if 'error' in l: return u, 'error', l['error'].get('message')
        e = l.get('fullExtent') or {}
        return u, l.get('layerType'), 'tex=%s cors=%s ext=%s,%s,%s,%s wkid=%s' % (bool(l.get('textureSetDefinitions')), bool(acao), e.get('xmin'), e.get('ymin'), e.get('xmax'), e.get('ymax'), (e.get('spatialReference') or {}).get('wkid'))
    except Exception as e: return u, 'fail', str(e)[:80]
allsv = []
for root in sys.argv[1:]: allsv += services(root.strip().rstrip('/'))
with cf.ThreadPoolExecutor(6) as ex:
    for r in ex.map(layer, allsv): print('\t'.join(map(str, r)))
