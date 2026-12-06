"""masterportal-3d.py: list the 3D layers (TileSet3D, Terrain3D, Oblique, Entities3D) declared in the layer
(services) JSON of Masterportal instances.
usage: python -I masterportal-3d.py <portal-url> [...]     (portal page URL, e.g. https://geoportal.x.de/portal/)
Finds config.js (or dynconfig *urlconfig.js) next to the page, reads layerConf, fetches it, prints TSV:
portal, typ, id, name, url. Anonymous GETs only.
"""
import sys, io, re, json, ssl, urllib.request, urllib.parse
sys.stdout.reconfigure(encoding="utf-8"); sys.stderr.reconfigure(encoding="utf-8")
ctx = ssl.create_default_context(); ctx.check_hostname = False; ctx.verify_mode = ssl.CERT_NONE
def get(u, n=30_000_000):
    r = urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0'}), timeout=40, context=ctx)
    return r.read(n).decode('utf-8-sig', 'replace'), r.geturl()
for portal in sys.argv[1:]:
    try:
        html, base = get(portal)
        scripts = re.findall(r'<script[^>]+src="([^"]+)"', html)
        cands = [s for s in scripts if re.search(r'config|urlconfig', s, re.I)] + ['config.js', '../config.js']
        layerconf = None
        for s in cands:
            try:
                js, _ = get(urllib.parse.urljoin(base, s), 2_000_000)
            except Exception:
                continue
            m = re.search(r'layerConf\s*["\']?\s*:\s*["\']([^"\']+)', js)
            if m: layerconf = urllib.parse.urljoin(base, m.group(1)); break
        if not layerconf:
            print(portal, 'NO-LAYERCONF', sep='\t'); continue
        txt, _ = get(layerconf)
        layers = json.loads(txt)
        n = 0
        for l in layers if isinstance(layers, list) else []:
            if str(l.get('typ', '')).lower() in ('tileset3d', 'terrain3d', 'oblique', 'entities3d'):
                n += 1; print(portal, l.get('typ'), l.get('id'), l.get('name'), l.get('url'), sep='\t')
        print(portal, 'LAYERS', len(layers) if isinstance(layers, list) else '?', '3d=%d' % n, layerconf, sep='\t', file=sys.stderr)
    except Exception as e:
        print(portal, 'ERR', repr(e)[:120], sep='\t', file=sys.stderr)
