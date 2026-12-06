"""ept_rgb.py: read the root node of an EPT dataset and report whether its points carry real colour.
usage: python -I ept_rgb.py <ept.json url> [...]"""
import sys, io, json, urllib.request, laspy, numpy as np
for u in sys.argv[1:]:
    base = u.rsplit('/', 1)[0]
    try:
        d = urllib.request.urlopen(base + '/ept-data/0-0-0-0.laz', timeout=180).read()
        las = laspy.read(io.BytesIO(d))
        r, g, b = (np.asarray(las.red), np.asarray(las.green), np.asarray(las.blue))
        print(u, len(r), 'nonzero=%.2f grey=%.2f' % (np.mean((r > 0) | (g > 0) | (b > 0)), np.mean((r == g) & (g == b))), 'mean', int(r.mean()), int(g.mean()), int(b.mean()))
    except Exception as e:
        print(u, 'ERR', e)
