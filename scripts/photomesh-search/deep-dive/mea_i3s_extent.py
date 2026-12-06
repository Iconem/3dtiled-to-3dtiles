"""mea_i3s_extent.py: WGS84 centre and approximate area of an I3S layer (store.extent, else fullExtent; projected
extents are converted with pyproj). usage: python -I mea_i3s_extent.py <layerUrl>...  (one JSON line each)"""
import sys, json, math, ssl, gzip, urllib.request, urllib.parse
CTX = ssl.create_default_context(); CTX.check_hostname = False; CTX.verify_mode = ssl.CERT_NONE
def j(u):
    u = urllib.parse.quote(u, safe=':/?&=%~+,;@!$()*#')
    d = urllib.request.urlopen(urllib.request.Request(u + ('&' if '?' in u else '?') + 'f=json',
        headers={'User-Agent': 'Mozilla/5.0', 'Origin': 'https://example.org'}), timeout=40, context=CTX).read()
    if d[:2] == b'\x1f\x8b': d = gzip.decompress(d)
    return json.loads(d)
def ext(url):
    lj = j(url)
    e = (lj.get('store') or {}).get('extent')
    fe = lj.get('fullExtent') or {}
    if not e and fe.get('xmin') is not None:
        e = [fe['xmin'], fe['ymin'], fe['xmax'], fe['ymax']]
    o = {'url': url}
    if e and max(abs(v) for v in e) > 360:
        sr = lj.get('spatialReference') or fe.get('spatialReference') or {}
        wk = sr.get('latestWkid') or sr.get('wkid')
        try:
            from pyproj import Transformer
            t = Transformer.from_crs(wk, 4326, always_xy=True)
            x0, y0 = t.transform(e[0], e[1]); x1, y1 = t.transform(e[2], e[3])
            o['projArea'] = round(abs(e[2] - e[0]) * abs(e[3] - e[1]) / 1e6, 2); e = [x0, y0, x1, y1]
        except Exception as ex:
            o['projErr'] = str(ex)[:60]; e = None
    if e:
        lat = (e[1] + e[3]) / 2
        o.update(lon=round((e[0] + e[2]) / 2, 5), lat=round(lat, 5),
                 approxKm2=round(abs(e[2] - e[0]) * 111.32 * math.cos(math.radians(lat)) * abs(e[3] - e[1]) * 110.57, 2))
    return o
if __name__ == '__main__':
    for u in sys.argv[1:]:
        try: print(json.dumps(ext(u)))
        except Exception as ex: print(json.dumps({'url': u, 'err': str(ex)[:100]}))
