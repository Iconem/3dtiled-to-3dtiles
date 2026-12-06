"""i3s_pc_rgb.py: for I3S point-cloud layers, read the RGB attribute statistics (layer/statistics/<key>) and CORS.
usage: python -I i3s_pc_rgb.py in.jsonl out.jsonl   (in.jsonl rows need 'layer'; rows with rgb==False are skipped)"""
import sys, json, gzip, urllib.request, urllib.error, concurrent.futures as cf
def get(u, origin=True):
    h = {'User-Agent': 'Mozilla/5.0'}
    if origin: h['Origin'] = 'https://example.org'
    r = urllib.request.urlopen(urllib.request.Request(u, headers=h), timeout=40)
    b = r.read()
    if b[:2] == bytes([31, 139]): b = gzip.decompress(b)
    return r.headers.get('Access-Control-Allow-Origin'), json.loads(b.decode('utf8', 'replace'))
def chk(r):
    o = dict(r)
    try:
        acao, lj = get(r['layer'] + '?f=json')
        o['cors'] = acao in ('*', 'https://example.org')
        key = next(a['key'] for a in lj['attributeStorageInfo'] if a['name'].upper() == 'RGB')
        _, st = get(r['layer'] + '/statistics/%s?f=json' % key)
        s = st.get('stats') or {}
        o['rgbstats'] = {k: s.get(k) for k in ('min', 'max', 'avg', 'count')}
        o['coloured'] = bool(s.get('max')) and bool(s.get('avg'))
        cls = next((a['key'] for a in lj['attributeStorageInfo'] if a['name'].upper() == 'CLASS_CODE'), None)
        if cls:
            _, sc = get(r['layer'] + '/statistics/%s?f=json' % cls)
            o['classes'] = [(x.get('value'), x.get('count')) for x in (sc.get('stats') or {}).get('histogram', {}).get('counts', [])][:0] or (sc.get('labels') or {}).get('labels')
            o['points'] = (sc.get('stats') or {}).get('count')
        o['vcs'] = (lj.get('spatialReference') or {}).get('vcsWkid')
    except Exception as e:
        o['err'] = str(e)[:80]
    return o
rows = [json.loads(l) for l in open(sys.argv[1], encoding='utf8')]
rows = [r for r in rows if r.get('rgb')]
with open(sys.argv[2], 'w', encoding='utf8') as f, cf.ThreadPoolExecutor(6) as ex:
    for o in ex.map(chk, rows): f.write(json.dumps(o, ensure_ascii=False) + '\n')
