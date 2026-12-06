"""europe-cities.py: pick the cities to search in Europe from GeoNames cities15000.
usage: python -I europe-cities.py <cities15000.txt> <out.tsv> [--top 50] [--min-pop 100000]
Takes the top N cities by population of each European country plus every city over --min-pop.
Russia is limited to west of the Urals (lon < 60), Kazakhstan excluded, Turkey included.
Output TSV: cc, name, asciiname, lat, lon, population, admin1
"""
import sys
EU = set("AD AL AT BA BE BG BY CH CY CZ DE DK EE ES FI FO FR GB GG GI GR HR HU IE IM IS IT JE LI LT LU LV MC MD ME MK MT NL NO PL PT RO RS RU SE SI SK SM TR UA VA XK AX".split())
args = sys.argv[1:]
src, out = args[0], args[1]
top = int(args[args.index('--top')+1]) if '--top' in args else 50
minpop = int(args[args.index('--min-pop')+1]) if '--min-pop' in args else 100000
rows = {}
for line in open(src, encoding='utf8'):
    f = line.rstrip('\n').split('\t')
    if len(f) < 15 or f[8] not in EU: continue
    lat, lon, pop = float(f[4]), float(f[5]), int(f[14] or 0)
    if f[8] == 'RU' and lon >= 60: continue
    if f[7].startswith('PPLX'): continue  # city sections
    rows.setdefault(f[8], []).append((pop, f[1], f[2], lat, lon, f[10]))
sel = []
for cc, lst in rows.items():
    lst.sort(reverse=True)
    for i, r in enumerate(lst):
        if i < top or r[0] >= minpop: sel.append((cc,) + r)
with open(out, 'w', encoding='utf8') as o:
    for cc, pop, name, asc, lat, lon, a1 in sorted(sel, key=lambda r: (r[0], -r[1])):
        o.write('\t'.join(map(str, (cc, name, asc, lat, lon, pop, a1))) + '\n')
print(len(sel), 'cities in', len(rows), 'countries', file=sys.stderr)
