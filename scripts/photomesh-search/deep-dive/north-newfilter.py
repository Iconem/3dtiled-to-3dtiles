"""north-newfilter.py: keep AGOL search hits (jsonl from agol-text-search.py) whose service URL is neither in
search3/europe/agol.jsonl (parent's bbox harvest) nor known (known-urls, found.json, photomesh-world, parts, sub-*).
usage: python -I north-newfilter.py hits.jsonl   -> prints new hits grouped by owner"""
import json, sys, os, re, glob, collections
sys.stdout.reconfigure(encoding='utf8')
S = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
def norm(u): return re.sub(r'/layers/\d+$', '', re.sub(r'^https?://', '', (u or '').strip()).split('?')[0].rstrip('/')).lower().replace('/tiles/', '/')
seen = set()
for l in open(os.path.join(S, 'search3/europe/agol.jsonl'), encoding='utf8'):
    try: seen.add(norm(json.loads(l).get('url')))
    except Exception: pass
for l in open(os.path.join(S, 'known-urls.txt'), encoding='utf8'): seen.add(norm(l))
for f in [os.path.join(S, 'search2/found.json'), os.path.join(S, 'photomesh-world.json')] + glob.glob(os.path.join(S, 'search3/parts/*.json')) + glob.glob(os.path.join(S, 'search3/europe/sub-*.json')):
    try:
        for r in json.load(open(f, encoding='utf8')): seen.add(norm(r.get('url')))
    except Exception: pass
by = collections.defaultdict(dict)
for l in open(sys.argv[1], encoding='utf8'):
    r = json.loads(l); n = norm(r['url'])
    if n and n not in seen: by[r['owner']][n] = r
for o, d in sorted(by.items(), key=lambda x: -len(x[1])):
    print(f'## {o} ({len(d)})')
    for r in list(d.values())[:int(os.environ.get('MAXN', '15'))]: print('  ', r['kw'], r['title'], '|', r['term'], '|', r['url'])
