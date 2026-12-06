"""ags_guess.py: probe guessed ArcGIS REST roots and print the live ones.
usage: python -I ags_guess.py hosts.txt > live.txt
hosts.txt: one host per line (e.g. gis.ostrava.cz). Tries https://<host>/{arcgis,server,ags,gis,arcgisserver}/rest/services?f=json
and prints each root that answers ArcGIS JSON (currentVersion). Low rate: 8 workers, 12 s timeout."""
import sys, json, ssl, urllib.request, concurrent.futures as cf
CTX = ssl.create_default_context(); CTX.check_hostname = False; CTX.verify_mode = ssl.CERT_NONE
INST = ['arcgis', 'server', 'ags', 'gis', 'arcgisserver']
def probe(h):
    out = []
    for i in INST:
        u = 'https://%s/%s/rest/services' % (h, i)
        try:
            b = urllib.request.urlopen(urllib.request.Request(u + '?f=json', headers={'User-Agent': 'Mozilla/5.0'}), timeout=12, context=CTX).read(4000).decode('utf8', 'replace')
            if 'currentVersion' in b: out.append(u)
        except Exception as e:
            if 'getaddrinfo' in str(e) or 'Name or service' in str(e): break
    return out
hosts = [l.strip() for l in open(sys.argv[1], encoding='utf8') if l.strip() and not l.startswith('#')]
with cf.ThreadPoolExecutor(8) as ex:
    for r in ex.map(probe, hosts):
        for u in r: print(u, flush=True)
