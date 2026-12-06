"""i3s-pc-rgb-sample.py: fetch the RGB attribute of the root node of I3S PointCloud layers and report whether colours vary.
usage: python -I i3s-pc-rgb-sample.py <layer-url> [...]   (.../SceneServer/layers/0)"""
import sys, json, gzip, urllib.request, urllib.parse
sys.stdout.reconfigure(encoding='utf8')
def get(u):
    raw = urllib.request.urlopen(urllib.request.Request(urllib.parse.quote(u, safe=':/%?=&'), headers={'User-Agent': 'Mozilla/5.0'}), timeout=40).read()
    return gzip.decompress(raw) if raw[:2] == b'\x1f\x8b' else raw
for u in sys.argv[1:]:
    try:
        d = json.loads(get(u + '?f=json'))
        key = next(a['key'] for a in d['attributeStorageInfo'] if a['name'] == 'RGB')
        b = get(f'{u}/nodes/0/attributes/{key}/0')
        trip = {b[i:i + 3] for i in range(0, min(len(b), 30000) - 2, 3)}
        print(f'{len(b)//3} pts, {len(trip)} distinct colours (sample), first {list(b[:9])}  {u}')
    except Exception as e:
        print('ERR', str(e)[:80], u)
