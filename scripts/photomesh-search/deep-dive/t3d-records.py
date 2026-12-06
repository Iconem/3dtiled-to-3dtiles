"""t3d-records.py: records for European 3DTiles Services from the earlier AGOL harvest (pw/data/tiles3d.json) whose item
extent was missing or global, so they were never placed; located here by probe-3dtiles.mjs.
usage: python -I t3d-records.py <t3d-probe.jsonl> <t3d-cand.tsv> <cities.tsv> <out.json> [--min-km2 1] [--drop REGEX]
Keeps textured or splat tilesets inside Europe; groups identical footprints (one record, siblings counted in notes).
"""
import sys, json, math, re, collections
sys.stdout.reconfigure(encoding='utf-8')
a = sys.argv[1:]
opt = lambda k, d: type(d)(a[a.index(k) + 1]) if k in a else d
mink, drop = opt('--min-km2', 1.0), re.compile(opt('--drop', r'^$'), re.I)
ISO = dict(x.split(':') for x in 'AD:AND AL:ALB AT:AUT BA:BIH BE:BEL BG:BGR BY:BLR CH:CHE CY:CYP CZ:CZE DE:DEU DK:DNK EE:EST ES:ESP FI:FIN FO:FRO FR:FRA GB:GBR GR:GRC HR:HRV HU:HUN IE:IRL IS:ISL IT:ITA LT:LTU LU:LUX LV:LVA MD:MDA ME:MNE MK:MKD MT:MLT NL:NLD NO:NOR PL:POL PT:PRT RO:ROU RS:SRB RU:RUS SE:SWE SI:SVN SK:SVK TR:TUR UA:UKR XK:XKX JE:JEY'.split())
cities = [l.rstrip('\n').split('\t') for l in open(a[2], encoding='utf8')]
meta = {l.split('\t')[0]: l.rstrip('\n').split('\t') for l in open(a[1], encoding='utf8')}
def nearest(lon, lat):
    return min(cities, key=lambda c: (float(c[4]) - lon) ** 2 * math.cos(math.radians(lat)) ** 2 + (float(c[3]) - lat) ** 2)
grp = collections.defaultdict(list)
for l in open(a[0], encoding='utf8'):
    r = json.loads(l)
    if not r['tested'].startswith('ok') or r.get('lon') is None or r['textured'] not in (True, 'splat'): continue
    if not (-25 < r['lon'] < 60 and 34 < r['lat'] < 72) or (r['approxKm2'] or 0) < mink: continue
    m = meta[r['url']]
    if drop.search(m[2]): continue
    grp[(round(r['lon'], 2), round(r['lat'], 2), round(r['approxKm2']))].append((r, m))
out = []
for k, v in grp.items():
    r, m = v[0]
    c = nearest(r['lon'], r['lat'])
    yr = re.findall(r'(?<!\d)(20[0-2]\d)(?!\d)', m[2])
    out.append({'name': m[2] + (' (Gaussian splats)' if r['textured'] == 'splat' else ' (3D Tiles mesh)'), 'country': ISO.get(c[0], c[0]), 'city': c[1],
                'format': '3dtiles', 'url': r['url'], 'cors': r['cors'], 'needs': '', 'textured': r['textured'], 'licence': 'not stated',
                'vendor': False, 'provider': 'ArcGIS Online user ' + m[3], 'year': int(yr[0]) if yr else None, 'lon': r['lon'], 'lat': r['lat'],
                'approxKm2': r['approxKm2'], 'tested': 'ok',
                'source': 'earlier ArcGIS Online 3DTiles Service harvest (pw/data/tiles3d.json), item extent missing or global so never located; probed here',
                'notes': r['notes'][:160] + ('; %d more copies with the same footprint: %s' % (len(v) - 1, ', '.join(x[0]['url'] for x in v[1:4])) if len(v) > 1 else '')})
json.dump(out, open(a[3], 'w', encoding='utf8'), ensure_ascii=False, indent=1)
print(len(out), 'records', collections.Counter(r['country'] for r in out).most_common())
