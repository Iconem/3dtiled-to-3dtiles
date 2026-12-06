"""agol_region.py: page every ArcGIS Online item of the given types whose extent intersects a bbox; splits the bbox in four
while a cell holds >= LIMIT items (default 5000). Pages until start > total, retrying failed pages. Anonymous public search.
usage: python -I agol_region.py "<q>" x0,y0,x1,y1 out.json [limit]"""
import sys, json, time, urllib.request, urllib.parse
Q, B, OUT = sys.argv[1], tuple(map(float, sys.argv[2].split(','))), sys.argv[3]
LIMIT = int(sys.argv[4]) if len(sys.argv) > 4 else 5000
def search(b, start=1, num=100):
    p = dict(q=Q, num=num, start=start, f='json', bbox=','.join(map(str, b)), sortField='created', sortOrder='asc')
    u = 'https://www.arcgis.com/sharing/rest/search?' + urllib.parse.urlencode(p)
    for i in range(6):
        try:
            r = json.load(urllib.request.urlopen(u, timeout=60))
            if 'total' in r: return r
        except Exception: pass
        time.sleep(3 * (i + 1))
    print('FAILED', b, start, file=sys.stderr)
    return None
items = {}
def cell(b, depth=0):
    r = search(b, num=1); t = r['total'] if r else 0
    print(b, t, file=sys.stderr)
    if t >= LIMIT and depth < 8:
        x0, y0, x1, y1 = b; xm, ym = (x0 + x1) / 2, (y0 + y1) / 2
        for c in [(x0, y0, xm, ym), (xm, y0, x1, ym), (x0, ym, xm, y1), (xm, ym, x1, y1)]: cell(c, depth + 1)
        return
    got = 0
    for s in range(1, min(t, 9901) + 1, 100):
        r = search(b, start=s)
        for it in (r or {}).get('results', []): items[it['id']] = it; got += 1
        time.sleep(0.25)
    print('  got', got, file=sys.stderr)
cell(B)
json.dump(list(items.values()), open(OUT, 'w', encoding='utf-8'), ensure_ascii=False)
print(len(items), file=sys.stderr)
