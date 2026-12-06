"""ags_crawl.py: crawl self-hosted ArcGIS Server REST roots (and the matching Enterprise portal search) for scene layers.
usage: python -I ags_crawl.py roots.txt out.jsonl [workers=8]
roots.txt: one https://host/<instance>/rest/services per line. For each SceneServer found, prints
{root, url, layers:[{id,layerType,name}]} ; for each portal hit {portal, url, title, type}. Low rate: one host at a time per worker."""
import sys, json, re, ssl, urllib.request, urllib.parse, concurrent.futures as cf
CTX = ssl.create_default_context(); CTX.check_hostname = False; CTX.verify_mode = ssl.CERT_NONE
def j(u, t=25):
    try:
        r = urllib.request.urlopen(urllib.request.Request(u + ('&' if '?' in u else '?') + 'f=json', headers={'User-Agent': 'Mozilla/5.0'}), timeout=t, context=CTX)
        return json.loads(r.read().decode('utf8', 'replace'))
    except Exception as e:
        return {'_err': str(e)[:80]}
def crawl(root):
    out = []
    top = j(root)
    if '_err' in top or 'error' in top:
        out.append({'root': root, 'err': top.get('_err') or str(top.get('error'))[:80]})
    else:
        folders = [None] + [f for f in (top.get('folders') or [])][:150]
        for f in folders:
            d = top if f is None else j(root + '/' + urllib.parse.quote(f))
            for s in d.get('services') or []:
                if s.get('type') != 'SceneServer': continue
                su = root + '/' + urllib.parse.quote(s['name']) + '/SceneServer'
                sd = j(su)
                out.append({'root': root, 'url': su, 'layers': [{'id': l.get('id'), 'layerType': l.get('layerType'), 'name': l.get('name')} for l in (sd.get('layers') or [])], 'err': sd.get('_err')})
    # Enterprise portal search (anonymous) on the same host
    host = re.match(r'(https?://[^/]+)', root).group(1)
    for p in ('/portal', '/arcgis', '/gis', '/portal2'):
        d = j(host + p + '/sharing/rest/search?num=100&q=' + urllib.parse.quote('type:"Scene Service" OR type:"3DTiles Service"'), t=15)
        if 'results' in d:
            for r in d['results']:
                out.append({'portal': host + p, 'url': r.get('url'), 'title': r.get('title'), 'type': r.get('type'), 'kw': [k for k in r.get('typeKeywords') or [] if k in ('IntegratedMesh', 'PointCloud', '3DObject', 'GaussianSplat', 'Point', 'Building')], 'extent': r.get('extent')})
            break
    out.append({'root': root, 'done': 1})
    return out
roots = [l.strip() for l in open(sys.argv[1], encoding='utf8') if l.strip() and not l.startswith('#')]
with open(sys.argv[2], 'a', encoding='utf8') as o, cf.ThreadPoolExecutor(int(sys.argv[3]) if len(sys.argv) > 3 else 8) as ex:
    for res in ex.map(crawl, roots):
        for r in res: o.write(json.dumps(r, ensure_ascii=False) + '\n')
        o.flush()
