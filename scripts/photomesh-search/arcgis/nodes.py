import json, sys, urllib.request, concurrent.futures as cf, ssl
CTX = ssl.create_default_context(); CTX.check_hostname=False; CTX.verify_mode=ssl.CERT_NONE
def ok(u):
    try:
        r = urllib.request.urlopen(urllib.request.Request(urllib.parse.quote(u, safe=':/?&=%'), headers={'User-Agent': 'Mozilla/5.0'}), timeout=30, context=CTX)
        d = r.read()
        if d[:2] == b'\x1f\x8b':
            import gzip; d = gzip.decompress(d)
        j = json.loads(d)
        return j if 'nodes' in j else None
    except Exception: return None
import urllib.parse
def count(r):
    u = r['url'].split('?')[0]; npp = r.get('nodesPerPage') or 64
    if not ok(u + '/nodepages/0'): return r['url'], None
    lo, hi = 0, 1
    while ok(u + '/nodepages/%d' % hi):
        lo = hi; hi *= 2
        if hi > 1 << 16: break
    while hi - lo > 1:
        m = (lo + hi) // 2
        if ok(u + '/nodepages/%d' % m): lo = m
        else: hi = m
    last = ok(u + '/nodepages/%d' % lo)
    return r['url'], lo * npp + len(last['nodes'])
rows = json.load(open(sys.argv[1], encoding='utf8'))
todo = [r for r in rows if r['format'] == 'i3s' and r.get('nodePages')]
res = {}
with cf.ThreadPoolExecutor(24) as ex:
    for u, n in ex.map(count, todo): res[u] = n
json.dump(res, open(sys.argv[2], 'w'))
print(len(res), sum(1 for v in res.values() if v))
