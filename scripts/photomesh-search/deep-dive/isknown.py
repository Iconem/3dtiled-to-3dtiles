"""isknown.py: tell whether URLs (or hosts) are already known.
usage: python -I isknown.py <url-or-host> [...]     prints KNOWN|SEEN(found/photomesh/parts)|new per argument
Checks known-urls.txt, search2/found.json, photomesh-world.json, search3/parts/*.json and search3/europe/sub-*.json.
A bare host (no path) lists every known URL on that host instead.
"""
import sys, json, glob, os, re
S = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
def norm(u):
    u = re.sub(r'^https?://', '', u.strip()).split('?')[0].rstrip('/')
    u = re.sub(r'/(tileset|root|layer|ept|metadata|cloud)\.(json|js)$', '', u)
    u = re.sub(r'/layers/\d+$', '', u)
    return u.lower()
known = {}
for l in open(os.path.join(S, 'known-urls.txt'), encoding='utf8'):
    if l.strip(): known[norm(l)] = 'KNOWN'
files = [os.path.join(S, 'search2', 'found.json'), os.path.join(S, 'photomesh-world.json')] + glob.glob(os.path.join(S, 'search3', 'parts', '*.json')) + glob.glob(os.path.join(S, 'search3', 'europe', 'sub-*.json'))
for f in files:
    try:
        for r in json.load(open(f, encoding='utf8')):
            if r.get('url'): known.setdefault(norm(r['url']), 'SEEN(%s%s)' % (os.path.basename(f), '' if str(r.get('tested','')).startswith('ok') else ' ' + str(r.get('tested'))[:40]))
    except Exception: pass
for a in sys.argv[1:]:
    n = norm(a)
    if '/' not in n:
        hits = [k + '  ' + v for k, v in known.items() if k.split('/')[0] == n or k.split('/')[0].endswith('.' + n)]
        print('%s: %d known' % (a, len(hits))); [print('  ' + h) for h in hits[:40]]
    else:
        hit = known.get(n) or next((v for k, v in known.items() if n.startswith(k + '/') or k.startswith(n + '/')), None)
        print((hit or 'new') + '  ' + a)
