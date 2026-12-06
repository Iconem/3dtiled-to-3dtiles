"""agol-filter.py: reduce agol-city-search output to new, local, candidate items.
usage: python -I agol-filter.py <agol.jsonl> <out.tsv> [--max-deg 3]
Drops items already known (known-urls, found.json, photomesh-world.json, pw/data im.json + tiles3d.json harvests),
items without URL and items whose extent is wider than --max-deg degrees (global/placeholder extents).
Output TSV: kind, url, title, owner, city, extent-width-deg, numViews, licence
"""
import sys, json, os, re
S = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
a = sys.argv[1:]; maxdeg = float(a[a.index('--max-deg')+1]) if '--max-deg' in a else 3
def norm(u): return re.sub(r'/layers/\d+$', '', re.sub(r'^https?://', '', (u or '').split('?')[0].rstrip('/'))).lower()
seen = set(norm(l) for l in open(os.path.join(S, 'known-urls.txt'), encoding='utf8') if l.strip())
ids = set()
for f in ['search2/found.json', 'photomesh-world.json', 'pw/data/im.json', 'pw/data/tiles3d.json', 'pw/data/im_all.json']:
    try:
        for r in json.load(open(os.path.join(S, f), encoding='utf8')):
            seen.add(norm(r.get('url'))); ids.add(r.get('id'))
    except Exception as e: print('skip', f, e, file=sys.stderr)
out, done = [], set()
for l in open(a[0], encoding='utf8'):
    r = json.loads(l)
    if r.get('marker') or not r.get('url') or r['id'] in ids or r['id'] in done: continue
    if norm(r['url']) in seen: continue
    e = r.get('extent') or [[0, 0], [360, 0]]
    w = max(e[1][0] - e[0][0], e[1][1] - e[0][1]) if e else 999
    if w > maxdeg or w <= 0: continue
    kw = r.get('typeKeywords') or []
    kind = 'mesh' if 'IntegratedMesh' in kw else 'pointcloud' if 'PointCloud' in kw else '3dtiles' if r['type'] == '3DTiles Service' else 'other'
    done.add(r['id'])
    out.append((kind, r['url'], (r['title'] or '').replace('\t', ' '), r.get('owner') or '', r['city'], '%.3f' % w, str(r.get('numViews')), re.sub(r'<[^>]+>|\s+', ' ', r.get('licenseInfo') or '')[:80]))
with open(a[1], 'w', encoding='utf8') as o:
    for row in sorted(out): o.write('\t'.join(row) + '\n')
from collections import Counter; print(len(out), Counter(r[0] for r in out), file=sys.stderr)
