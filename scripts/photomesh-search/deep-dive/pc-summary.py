"""pc-summary.py: group RGB I3S point-cloud probe results by country and owner.
usage: python -I pc-summary.py <pc-probe.jsonl> <agol-new.tsv> [--min-km2 2]
"""
import sys, json, collections
sys.stdout.reconfigure(encoding="utf-8")
a = sys.argv[1:]; mink = float(a[a.index('--min-km2')+1]) if '--min-km2' in a else 2
rows = [json.loads(l) for l in open(a[0], encoding='utf8')]
meta = {l.split('\t')[1]: l.rstrip('\n').split('\t') for l in open(a[1], encoding='utf8')}
big = [r for r in rows if r['tested'] == 'ok' and r['rgb'] and (r['approxKm2'] or 0) >= mink]
by = collections.defaultdict(list)
for r in big:
    m = meta[r['src']]; by[(m[4].split('/')[0], m[3])].append((r['approxKm2'], m[2], r['src'].split('/services/')[1].split('/')[0], m[4], r['wkid'], r['cors'], m[6]))
print(len(big), 'layers', len(by), 'owners')
for k, v in sorted(by.items()):
    print(k, len(v), 'sum km2 %.0f' % sum(x[0] for x in v))
    for x in sorted(v, reverse=True)[:5]: print('    %.1f km2 | %s | %s | %s | wkid %s cors %s views %s' % x)
