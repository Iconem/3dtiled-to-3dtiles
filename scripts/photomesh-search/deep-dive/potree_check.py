"""potree_check.py: read Potree 1.x cloud.js URLs and report points, bbox, lon/lat (given an EPSG) and whether the root r.laz has RGB.
usage: python -I potree_check.py <epsg> <cloud.js url> [...]"""
import sys, json, ssl, io, urllib.request
CTX = ssl.create_default_context(); CTX.check_hostname = False; CTX.verify_mode = ssl.CERT_NONE
from pyproj import Transformer
import laspy
t = Transformer.from_crs('EPSG:' + sys.argv[1], 'EPSG:4326', always_xy=True)
get = lambda u: urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0'}), timeout=120, context=CTX).read()
for u in sys.argv[2:]:
    try:
        c = json.loads(get(u)); b = c.get('tightBoundingBox') or c['boundingBox']
        lon, lat = t.transform((b['lx'] + b['ux']) / 2, (b['ly'] + b['uy']) / 2)
        l = laspy.read(io.BytesIO(get(u.rsplit('/', 1)[0] + '/' + c.get('octreeDir', 'data') + '/r/r.laz')))
        rgb = 'red' in l.point_format.dimension_names and len(set(l.red[:2000].tolist())) > 1
        print(json.dumps({'url': u, 'points': c.get('points'), 'lon': round(lon, 5), 'lat': round(lat, 5), 'km2': round((b['ux'] - b['lx']) * (b['uy'] - b['ly']) / 1e6), 'rgb': rgb}))
    except Exception as e:
        print(json.dumps({'url': u, 'err': str(e)[:100]}))
