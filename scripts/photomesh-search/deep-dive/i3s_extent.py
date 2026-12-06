"""i3s_extent.py: print store extent, CRS, size (km2) and lon/lat centre of I3S layers.
usage: python -I i3s_extent.py urls.txt      (one .../SceneServer/layers/0 per line)
Uses pyproj if available to convert the centre to WGS84."""
import sys, json, ssl, urllib.request
CTX = ssl.create_default_context(); CTX.check_hostname = False; CTX.verify_mode = ssl.CERT_NONE
try:
    from pyproj import Transformer
except Exception:
    Transformer = None
for u in [l.strip() for l in open(sys.argv[1], encoding='utf8') if l.strip()]:
    try:
        d = json.loads(urllib.request.urlopen(urllib.request.Request(u + '?f=json', headers={'User-Agent': 'Mozilla/5.0'}), timeout=25, context=CTX).read())
        st = d.get('store', {}); e = st.get('extent'); crs = st.get('vertexCRS') or str(d.get('spatialReference'))
        epsg = crs.rsplit('/', 1)[-1] if 'EPSG' in crs else None
        cx, cy = (e[0] + e[2]) / 2, (e[1] + e[3]) / 2
        if epsg and epsg != '4326' and Transformer:
            lon, lat = Transformer.from_crs('EPSG:' + epsg, 'EPSG:4326', always_xy=True).transform(cx, cy)
            km2 = (e[2] - e[0]) * (e[3] - e[1]) / 1e6
        else:
            lon, lat = cx, cy; import math
            km2 = (e[2] - e[0]) * 111.32 * math.cos(math.radians(cy)) * (e[3] - e[1]) * 110.57
        print(json.dumps({'url': u, 'name': d.get('name'), 'epsg': epsg, 'lon': round(lon, 5), 'lat': round(lat, 5), 'km2': round(km2, 3), 'desc': (d.get('description') or '')[:60]}, ensure_ascii=False))
    except Exception as ex:
        print(json.dumps({'url': u, 'err': str(ex)[:80]}))
