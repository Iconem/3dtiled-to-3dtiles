"""pc-records.py: turn RGB I3S point-cloud probe results into found.json-style records.
usage: python -I pc-records.py <pc-probe.jsonl> <agol-new.tsv> <cities.tsv> <out.json> [--min-km2 10] [--per-owner 3]
Keeps layers with an RGB attribute and an extent of at least --min-km2, up to --per-owner largest per owner
(siblings are counted in the notes). Location: layer extent centre if geographic, else the searched city.
"""
import sys, json, re, collections
a = sys.argv[1:]
opt = lambda k, d: type(d)(a[a.index(k) + 1]) if k in a else d
mink, per = opt('--min-km2', 10.0), opt('--per-owner', 3)
ISO = dict(x.split(':') for x in 'AD:AND AL:ALB AT:AUT BA:BIH BE:BEL BG:BGR BY:BLR CH:CHE CY:CYP CZ:CZE DE:DEU DK:DNK EE:EST ES:ESP FI:FIN FO:FRO FR:FRA GB:GBR GR:GRC HR:HRV HU:HUN IE:IRL IS:ISL IT:ITA LT:LTU LU:LUX LV:LVA MD:MDA ME:MNE MK:MKD MT:MLT NL:NLD NO:NOR PL:POL PT:PRT RO:ROU RS:SRB RU:RUS SE:SWE SI:SVN SK:SVK TR:TUR UA:UKR XK:XKX'.split())
city = {}
for l in open(a[2], encoding='utf8'):
    f = l.rstrip('\n').split('\t'); city[f[0] + '/' + f[1]] = (float(f[4]), float(f[3]))
meta = {l.split('\t')[1]: l.rstrip('\n').split('\t') for l in open(a[1], encoding='utf8')}
rows = [json.loads(l) for l in open(a[0], encoding='utf8')]
big = [r for r in rows if r['tested'] == 'ok' and r['rgb'] and (r['approxKm2'] or 0) >= mink]
by = collections.defaultdict(list)
for r in big: by[meta[r['src']][3]].append(r)
out = []
for owner, lst in by.items():
    lst.sort(key=lambda r: -r['approxKm2'])
    for r in lst[:per]:
        m = meta[r['src']]; cc, cname = m[4].split('/', 1)
        lon, lat = (r['lon'], r['lat']) if r['lon'] is not None else city[m[4]]
        yr = re.findall(r'(?<!\d)(20[0-2]\d)(?!\d)', m[2] + ' ' + r['src'])
        out.append({'name': m[2] + ' (colour point cloud)', 'country': ISO.get(cc, cc), 'city': cname, 'format': 'i3s', 'url': r['url'],
                    'cors': r['cors'], 'needs': '', 'textured': 'rgb-points', 'licence': m[7].strip() or 'not stated', 'vendor': False,
                    'provider': 'ArcGIS Online user ' + owner, 'year': int(yr[0]) if yr else None, 'lon': round(lon, 5), 'lat': round(lat, 5),
                    'approxKm2': round(r['approxKm2'], 1), 'tested': 'ok',
                    'source': 'ArcGIS Online bbox search around ' + cname + ' (typekeywords PointCloud)',
                    'notes': 'I3S %s PointCloud, RGB attribute present (colour not decoded), wkid %s, %d views on AGOL%s' % (
                        r.get('version'), r['wkid'], int(m[6]) if m[6].isdigit() else 0,
                        '; %d more RGB layers >= %g km2 by the same owner' % (len(lst) - per, mink) if len(lst) > per else '')})
json.dump(out, open(a[3], 'w', encoding='utf8'), ensure_ascii=False, indent=1)
print(len(out), 'records', collections.Counter(r['country'] for r in out).most_common())
