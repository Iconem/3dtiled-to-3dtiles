"""am_cities.py: pick the Americas city list from GeoNames cities15000.txt.
usage: python -I am_cities.py <cities15000.txt> <out.tsv>
US top 150; CA MX BR AR CO CL PE top 50; every other Americas country top 20 (by population, PPL* features)."""
import sys, collections
AM = set('US CA MX BR AR CO CL PE VE EC BO PY UY GY SR GF CR PA NI HN SV GT BZ CU DO HT JM PR TT BS BB LC VC GD AG DM KN AW CW SX BQ MQ GP BL MF KY TC VG VI BM GL PM FK AI MS'.split())
BIG = {'US': 150, **{c: 50 for c in 'CA MX BR AR CO CL PE'.split()}}
by = collections.defaultdict(list)
for line in open(sys.argv[1], encoding='utf8'):
    f = line.rstrip('\n').split('\t')
    if f[8] in AM and f[7].startswith('PPL') and f[7] != 'PPLX':
        by[f[8]].append((int(f[14] or 0), f[1], float(f[4]), float(f[5]), f[10]))
with open(sys.argv[2], 'w', encoding='utf8') as o:
    for cc, rows in sorted(by.items()):
        rows.sort(reverse=True)
        for pop, name, lat, lon, adm1 in rows[:BIG.get(cc, 20)]:
            o.write(f'{cc}\t{name}\t{lat}\t{lon}\t{pop}\t{adm1}\n')
