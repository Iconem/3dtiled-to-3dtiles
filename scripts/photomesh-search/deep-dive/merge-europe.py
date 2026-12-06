"""merge-europe.py: merge the Europe sub-part files (europe/sub-*.json) into parts/europe.json.
usage: python -I merge-europe.py
Dedupes by normalised URL (first record wins, 'ok' records preferred), drops URLs already in known-urls.txt,
search2/found.json or photomesh-world.json, tags each record's notes with its sub-part, and prints counts.
"""
import json, glob, os, re, sys, collections
sys.stdout.reconfigure(encoding='utf-8')
H = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); S = os.path.dirname(H)
def norm(u):
    u = re.sub(r'^https?://', '', (u or '').strip()).split('?')[0].rstrip('/')
    u = re.sub(r'/(tileset|root|layer|ept|metadata|cloud)\.(json|js)$', '', u)
    return re.sub(r'/layers/\d+$', '', u).lower()
known = set(norm(l) for l in open(os.path.join(S, 'known-urls.txt'), encoding='utf8') if l.strip())
for f in ['search2/found.json', 'photomesh-world.json']:
    known |= {norm(r.get('url')) for r in json.load(open(os.path.join(S, f), encoding='utf8'))}
recs, dropped = {}, 0
for f in sorted(glob.glob(os.path.join(H, 'europe', 'sub-*.json'))):
    tag = os.path.basename(f)[4:-5]
    try: lst = json.load(open(f, encoding='utf8'))
    except Exception as e: print('unreadable', f, e); continue
    for r in lst:
        n = norm(r.get('url'))
        if not n or n in known: dropped += 1; continue
        r = dict(r); r['notes'] = (r.get('notes') or '') + ('; ' if r.get('notes') else '') + 'sub:' + tag
        old = recs.get(n)
        if old is None or (not str(old.get('tested', '')).startswith('ok') and str(r.get('tested', '')).startswith('ok')):
            recs[n] = r
out = list(recs.values())
json.dump(out, open(os.path.join(H, 'parts', 'europe.json'), 'w', encoding='utf8'), ensure_ascii=False, indent=1)
ok = [r for r in out if str(r.get('tested', '')).startswith('ok')]
print(len(out), 'records,', len(ok), 'ok,', dropped, 'dropped as known')
print(collections.Counter((r.get('country'), r.get('format')) for r in ok).most_common())
print(collections.Counter(str(r.get('textured')) for r in ok))
