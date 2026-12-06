"""agol_hosts.py: for each city, search ArcGIS Online (anonymous) for service items inside a bbox around the city and
collect the self-hosted ArcGIS Server REST roots they point to (hosts outside arcgis.com).
usage: python -I agol_hosts.py cities.tsv out.jsonl [halfwidth_deg=0.6] [max_items=500]
Query = city name (quoted) + service types; items kept when their extent lies within the bbox (big-extent items dropped).
cities.tsv: cc, name, lat, lon, ... (from am_cities.py). Output: one line per city {cc, city, roots:{root: count}}."""
import sys, json, re, urllib.request, urllib.parse, concurrent.futures as cf, time
Q = 'type:("Map Service" OR "Feature Service" OR "Image Service" OR "Scene Service" OR "Vector Tile Service" OR "3DTiles Service")'
HW = float(sys.argv[3]) if len(sys.argv) > 3 else 0.6
MAXN = int(sys.argv[4]) if len(sys.argv) > 4 else 500
SKIP = re.compile(r'(arcgis\.com|arcgisonline\.com|esri\.com|arcgis\.net)$', re.I)
def search(name, bbox, start):
    p = {'q': '"%s" %s' % (name.replace('"', ''), Q), 'bbox': ','.join('%.4f' % v for v in bbox), 'num': 100, 'start': start, 'f': 'json', 'sortField': 'numviews', 'sortOrder': 'desc'}
    u = 'https://www.arcgis.com/sharing/rest/search?' + urllib.parse.urlencode(p)
    for i in range(3):
        try:
            return json.load(urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0'}), timeout=60))
        except Exception:
            time.sleep(3)
    return {'total': 0, 'results': []}
def root_of(url):
    m = re.match(r'(https?://[^/]+/[^?]*?/rest/services)', url or '', re.I)
    if not m: return None
    host = urllib.parse.urlparse(m.group(1)).hostname or ''
    return None if SKIP.search(host) else m.group(1)
def city(row):
    cc, name, lat, lon = row[0], row[1], float(row[2]), float(row[3])
    bbox = (lon - HW, lat - HW, lon + HW, lat + HW)
    roots, start, total = {}, 1, None
    while start <= min(MAXN, total if total is not None else MAXN):
        d = search(name, bbox, start); total = d.get('total', 0)
        for r in d.get('results', []):
            e = r.get('extent') or []
            if not e or not (bbox[0] <= e[0][0] and e[1][0] <= bbox[2] and bbox[1] <= e[0][1] and e[1][1] <= bbox[3]): continue
            rt = root_of(r.get('url'))
            if rt: roots[rt] = roots.get(rt, 0) + 1
        if not d.get('results') or d.get('nextStart', -1) < 0: break
        start = d['nextStart']
    return {'cc': cc, 'city': name, 'lat': lat, 'lon': lon, 'total': total, 'roots': roots}
rows = [l.rstrip('\n').split('\t') for l in open(sys.argv[1], encoding='utf8') if l.strip()]
with open(sys.argv[2], 'a', encoding='utf8') as o, cf.ThreadPoolExecutor(6) as ex:
    for res in ex.map(city, rows):
        o.write(json.dumps(res, ensure_ascii=False) + '\n'); o.flush()
