"""nearest.py: nearest GeoNames city (cities15000) for a lon/lat -> (iso2, name, km)."""
import os, math
SRC = os.path.join(os.path.dirname(__file__), '..', '..', 'search2', 'dl', 'geonames', 'cities15000.txt')
_C = None
def _load():
    global _C
    if _C is None:
        _C = {}
        for line in open(SRC, encoding='utf-8'):
            f = line.split('\t'); la, lo = float(f[4]), float(f[5])
            _C.setdefault((int(la), int(lo)), []).append((la, lo, f[8], f[1]))
    return _C
def nearest(lon, lat):
    C = _load(); best = (1e9, None, None)
    for dy in range(-2, 3):
        for dx in range(-2, 3):
            for la, lo, cc, nm in C.get((int(lat) + dy, int(lon) + dx), []):
                d = math.hypot((lo - lon) * math.cos(math.radians(lat)), la - lat) * 111.2
                if d < best[0]: best = (d, cc, nm)
    return best[1], best[2], round(best[0], 1)
