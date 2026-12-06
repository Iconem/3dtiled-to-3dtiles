"""mea_cities.py: top-N cities per country of the MEA scope from GeoNames cities15000.txt -> ../mea/cities.json"""
import sys, os, json, collections
sys.path.insert(0, os.path.dirname(__file__)); import mea_countries as m
N = int(sys.argv[1]) if len(sys.argv) > 1 else 50
src = os.path.join(os.path.dirname(__file__), '..', '..', 'search2', 'dl', 'geonames', 'cities15000.txt')
by = collections.defaultdict(list)
for line in open(src, encoding='utf-8'):
    f = line.rstrip('\n').split('\t')
    if f[8] in m.MEA:
        by[f[8]].append(dict(name=f[1], asciiname=f[2], lat=float(f[4]), lon=float(f[5]), cc=m.MEA[f[8]], pop=int(f[14] or 0)))
out = []
for cc, l in by.items():
    l.sort(key=lambda c: -c['pop']); out += l[:N]
json.dump(out, open(os.path.join(os.path.dirname(__file__), '..', 'mea', 'cities.json'), 'w', encoding='utf-8'), ensure_ascii=False)
print(len(out), {m.MEA[k]: min(len(v), N) for k, v in by.items()})
