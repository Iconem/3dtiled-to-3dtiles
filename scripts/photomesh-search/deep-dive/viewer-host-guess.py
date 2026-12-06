"""viewer-host-guess.py: guess 3D viewer hostnames (VC Map, plexmap, Cesium apps) on city domains and print the
page title and a viewer fingerprint for those that answer.
usage: python -I viewer-host-guess.py domains.txt [prefix,prefix,...] > out.tsv
Wildcard-DNS domains are detected (random label resolves) and skipped. Anonymous GET of / only.
"""
import sys, io, socket, ssl, re, urllib.request, concurrent.futures as cf, random, string
sys.stdout.reconfigure(encoding="utf-8"); sys.stderr.reconfigure(encoding="utf-8")
PREFIXES = ['3d', 'stadtmodell', '3d-stadtmodell', '3dstadtmodell', 'vcmap', 'virtualcity', 'digitaler-zwilling', 'digitalerzwilling', 'dz', 'twin', '3d.geoportal', 'geoportal3d', 'stadtplan3d', 'mesh', 'cesium', 'smartcity']
if len(sys.argv) > 2: PREFIXES = sys.argv[2].split(',')
ctx = ssl.create_default_context(); ctx.check_hostname = False; ctx.verify_mode = ssl.CERT_NONE
def res(h):
    try: return socket.getaddrinfo(h, 443)[0][4][0]
    except Exception: return None
def page(h):
    try:
        r = urllib.request.urlopen(urllib.request.Request('https://' + h + '/', headers={'User-Agent': 'Mozilla/5.0'}), timeout=12, context=ctx)
        b = r.read(400000).decode('utf8', 'replace'); u = r.geturl()
    except Exception as e:
        return None
    t = (re.search(r'<title>([^<]*)', b, re.I) or [None, ''])[1].strip()
    fp = [k for k, pat in [('vcmap', r'vcs-ui|vcmap|virtualcity'), ('plexmap', r'plexmap'), ('cesium', r'[Cc]esium'), ('arcgis', r'arcgis|jimu'), ('masterportal', r'masterportal'), ('itowns', r'itowns'), ('potree', r'potree')] if re.search(pat, b)]
    return u, t, ','.join(fp)
doms = [l.strip() for l in open(sys.argv[1]) if l.strip() and not l.startswith('#')]
rnd = ''.join(random.choice(string.ascii_lowercase) for _ in range(12))
with cf.ThreadPoolExecutor(32) as ex:
    wild = dict(zip(doms, ex.map(lambda d: res(rnd + '.' + d), doms)))
    hosts = [f'{p}.{d}' for d in doms for p in PREFIXES]
    ips = dict(zip(hosts, ex.map(res, hosts)))
hosts = [h for h in hosts if ips[h] and ips[h] != wild.get(h.split('.', h.count('.') - 1)[-1] if False else None)]
hosts = [h for h in hosts if not any(wild[d] and h.endswith('.' + d) and ips[h] == wild[d] for d in doms)]
print(f'# {len(hosts)} hosts', file=sys.stderr)
with cf.ThreadPoolExecutor(16) as ex:
    for h, p in zip(hosts, ex.map(page, hosts)):
        if p: print(h, *p, sep='\t', flush=True)
