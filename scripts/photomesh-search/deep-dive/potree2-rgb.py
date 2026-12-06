"""potree2-rgb.py: tell whether a Potree 2 point cloud (metadata.json) has real colours.
usage: python -I potree2-rgb.py <metadata.json url> [...]
Reads metadata.json, the root node from hierarchy.bin and the root points from octree.bin (DEFAULT encoding only),
then prints point count, bbox and the share of root points whose rgb is non-zero / non-grey. Anonymous GETs only.
"""
import sys, json, struct, urllib.request
def get(url, rng=None):
    req = urllib.request.Request(url, headers={'User-Agent': 'pc-probe/1.0', **({'Range': 'bytes=%d-%d' % rng} if rng else {})})
    return urllib.request.urlopen(req, timeout=30).read()
for url in sys.argv[1:]:
    try:
        m = json.loads(get(url)); base = url.rsplit('/', 1)[0]
        names = [a['name'] for a in m['attributes']]
        if 'rgb' not in names: print(url, 'NO rgb attribute'); continue
        if m.get('encoding', 'DEFAULT') != 'DEFAULT': print(url, 'rgb attribute, encoding', m.get('encoding'), '(not decoded)'); continue
        off = sum(a['size'] for a in m['attributes'][:names.index('rgb')]); stride = sum(a['size'] for a in m['attributes'])
        h = get(base + '/hierarchy.bin', (0, 21)); _, _, n, bo, bs = struct.unpack('<BBIqq', h)
        pts = get(base + '/octree.bin', (bo, bo + min(bs, stride * 20000) - 1)); k = len(pts) // stride
        col = grey = 0
        for i in range(k):
            r, g, b = struct.unpack_from('<HHH', pts, i * stride + off)
            if r or g or b: col += 1
            if r == g == b: grey += 1
        print(url, 'points', m['points'], 'root sample', k, 'nonzero rgb %.0f%%' % (100 * col / max(k, 1)), 'grey %.0f%%' % (100 * grey / max(k, 1)), 'bbox', [round(v) for v in m['boundingBox']['min'][:2] + m['boundingBox']['max'][:2]])
    except Exception as e: print(url, 'error', e)
