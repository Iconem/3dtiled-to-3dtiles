import os, json, sys, urllib.request, urllib.parse, concurrent.futures as cf, time
OUT = sys.argv[2]
Q = sys.argv[1]
def search(bbox, start=1, num=100):
    p = {'q': Q, 'num': num, 'start': start, 'f': 'json', **({'bbox': ','.join(map(str, bbox))} if bbox else {}),
         'sortField': 'created', 'sortOrder': os.environ.get('ORD','asc')}
    u = 'https://www.arcgis.com/sharing/rest/search?' + urllib.parse.urlencode(p)
    for i in range(4):
        try:
            return json.load(urllib.request.urlopen(u, timeout=60))
        except Exception as e:
            time.sleep(2)
    return {'total': 0, 'results': []}
cells = []
def split(b, depth=0):
    t = search(b, num=1)['total']
    if t == 0: return
    if t >= 9000 and depth < 10:
        x0, y0, x1, y1 = b; xm = (x0+x1)/2; ym = (y0+y1)/2
        for c in [(x0,y0,xm,ym),(xm,y0,x1,ym),(x0,ym,xm,y1),(xm,ym,x1,y1)]:
            split(c, depth+1)
    else:
        cells.append((b, t))
import os
if os.environ.get('NOBBOX'): cells.append((None, search(None,num=1)['total']))
else: split((-180,-90,180,90))
print('cells', len(cells), sum(t for _, t in cells), file=sys.stderr)
items = {}
def fetch(args):
    b, start = args
    return search(b, start)['results']
jobs = [(b, s) for b, t in cells for s in range(1, min(t, 9901)+1, 100)]
with cf.ThreadPoolExecutor(12) as ex:
    for res in ex.map(fetch, jobs):
        for r in res:
            items[r['id']] = {k: r.get(k) for k in ('id','owner','title','type','typeKeywords','url','extent','size','tags','created','modified','licenseInfo','accessInformation','snippet','culture','numViews','orgId')}
json.dump(list(items.values()), open(OUT, 'w', encoding='utf8'))
print('items', len(items), file=sys.stderr)
