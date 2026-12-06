"""od-pc-records.py: records for RGB I3S point clouds found through AGOL org directories (agol-org-dirs.py + i3s-pointcloud-probe.py).
usage: python -I od-pc-records.py <od-probe.jsonl> <od-scene.tsv> <cities.tsv> <out.json> [--min-km2 10] [--per-org 4]
Re-reads each candidate layer's extent, reprojects its centre to WGS84 (pyproj), keeps layers inside Europe
(lon -25..60, lat 34..72), names the nearest city from cities.tsv, drops class subsets (vegetation, trees, wires),
keeps the --per-org largest per org (siblings counted in notes).
"""
import sys, json, re, math, ssl, gzip, collections, urllib.request, urllib.parse
from pyproj import Transformer
sys.stdout.reconfigure(encoding='utf-8')
a = sys.argv[1:]
opt = lambda k, d: type(d)(a[a.index(k) + 1]) if k in a else d
mink, per = opt('--min-km2', 10.0), opt('--per-org', 4)
ISO = dict(x.split(':') for x in 'AD:AND AL:ALB AT:AUT BA:BIH BE:BEL BG:BGR BY:BLR CH:CHE CY:CYP CZ:CZE DE:DEU DK:DNK EE:EST ES:ESP FI:FIN FO:FRO FR:FRA GB:GBR GR:GRC HR:HRV HU:HUN IE:IRL IS:ISL IT:ITA LT:LTU LU:LUX LV:LVA MD:MDA ME:MNE MK:MKD MT:MLT NL:NLD NO:NOR PL:POL PT:PRT RO:ROU RS:SRB RU:RUS SE:SWE SI:SVN SK:SVK TR:TUR UA:UKR XK:XKX'.split())
cities = [l.rstrip('\n').split('\t') for l in open(a[2], encoding='utf8')]
meta = {l.split('\t')[0]: l.rstrip('\n').split('\t') for l in open(a[1], encoding='utf8')}
bad = re.compile(r'vege|puusto|puut|kasvillisuus|rakennukset|wire|conductor|arbres|powerline|tree|baum|bomen|tunnel|_veg|vegetasjon|trær', re.I)
UA = {'User-Agent': 'Mozilla/5.0 (od-pc)'}


def layer(u):
    d = urllib.request.urlopen(urllib.request.Request(urllib.parse.quote(u + '?f=json', safe=':/?&=%~+,;@!$()*#'), headers=UA), timeout=60).read()
    return json.loads(gzip.decompress(d) if d[:2] == b'\x1f\x8b' else d)


def centre_area(j):
    e = (j.get('store') or {}).get('extent')
    sr = j.get('spatialReference') or {}
    w = sr.get('latestWkid') or sr.get('wkid')
    if not e or not w: return None
    x0, y0, x1, y1 = e
    if abs(x0) <= 180 and abs(y0) <= 90 and abs(x1) <= 180 and abs(y1) <= 90:
        lon, lat = (x0 + x1) / 2, (y0 + y1) / 2
        return lon, lat, abs(x1 - x0) * 111.32 * math.cos(math.radians(lat)) * abs(y1 - y0) * 110.57
    t = Transformer.from_crs(int(w), 4326, always_xy=True)
    (lo0, la0), (lo1, la1) = t.transform(x0, y0), t.transform(x1, y1)
    lon, lat = (lo0 + lo1) / 2, (la0 + la1) / 2
    return lon, lat, abs(lo1 - lo0) * 111.32 * math.cos(math.radians(lat)) * abs(la1 - la0) * 110.57


def nearest(lon, lat):
    return min(cities, key=lambda c: (float(c[4]) - lon) ** 2 * math.cos(math.radians(lat)) ** 2 + (float(c[3]) - lat) ** 2)


by = collections.defaultdict(list)
for l in open(a[0], encoding='utf8'):
    r = json.loads(l)
    if r['tested'] != 'ok' or r.get('layerType') != 'PointCloud' or not r.get('rgb') or (r.get('approxKm2') or 0) < mink: continue
    m = meta[r['src']]
    if bad.search(m[2] + ' ' + (r.get('name') or '')): continue
    try:
        ca = centre_area(layer(r['url']))
    except Exception as e:
        print('skip', r['url'], e, file=sys.stderr); continue
    if not ca or not (-25 < ca[0] < 60 and 34 < ca[1] < 72) or ca[2] < mink: continue
    by[m[1]].append((ca[2], ca[0], ca[1], r, m))
out = []
for org, lst in by.items():
    lst.sort(key=lambda x: -x[0])
    for km2, lon, lat, r, m in lst[:per]:
        c = nearest(lon, lat)
        yr = re.findall(r'(?<!\d)(20[0-2]\d)(?!\d)', m[2])
        out.append({'name': m[2] + ' (colour point cloud)', 'country': ISO.get(c[0], c[0]), 'city': c[1], 'format': 'i3s', 'url': r['url'],
                    'cors': r['cors'], 'needs': '', 'textured': 'rgb-points', 'licence': 'not stated', 'vendor': False,
                    'provider': 'ArcGIS Online org ' + org, 'year': int(yr[0]) if yr else None, 'lon': round(lon, 5), 'lat': round(lat, 5),
                    'approxKm2': round(km2, 1), 'tested': 'ok',
                    'source': 'ArcGIS Online org REST directory listing (tiles*.arcgis.com/<org>/arcgis/rest/services), org seen in a European bbox search',
                    'notes': 'I3S %s PointCloud with RGB attribute (colour not decoded), wkid %s; not found by item search (item private or extent missing)%s' % (
                        r.get('version'), r.get('wkid'), '; %d more RGB layers >= %g km2 in this org' % (len(lst) - per, mink) if len(lst) > per else '')})
json.dump(out, open(a[3], 'w', encoding='utf8'), ensure_ascii=False, indent=1)
print(len(out), 'records')
for r in sorted(out, key=lambda r: (r['country'], -r['approxKm2'])):
    print(r['country'], r['city'], r['approxKm2'], r['name'][:70], r['url'][:60])
