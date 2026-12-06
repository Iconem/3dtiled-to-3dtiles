"""i3s_size.py: quick I3S scene layer probe: layerType, textured, CORS, centre and approx area (from the root node OBB
in nodepages/0, else store/full extent). usage: python -I i3s_size.py urls.txt out.jsonl [workers=12]"""
import sys, json, gzip, ssl, math, re, urllib.request, concurrent.futures as cf
CTX = ssl.create_default_context(); CTX.check_hostname = False; CTX.verify_mode = ssl.CERT_NONE
def get(u):
    r = urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0', 'Origin': 'https://example.org'}), timeout=40, context=CTX)
    b = r.read()
    if b[:2] == bytes([31, 139]): b = gzip.decompress(b)
    return r.headers.get('Access-Control-Allow-Origin'), json.loads(b.decode('utf8', 'replace'))
def probe(u):
    base = re.sub(r'/layers/\d+/?$', '', u.strip().rstrip('/'))
    o = {'src': base}
    try:
        acao, sj = get(base + '?f=json')
        lid = (sj.get('layers') or [{}])[0].get('id', 0)
        lu = base + '/layers/%s' % lid
        acao, lj = get(lu + '?f=json')
        if 'error' in lj: return dict(o, tested='fail:' + str(lj['error'].get('message')))
        o.update(url=lu, layerType=lj.get('layerType'), name=lj.get('name'), cors=acao in ('*', 'https://example.org'),
                 textured=bool(lj.get('textureSetDefinitions')) or bool((lj.get('store') or {}).get('textureEncoding')),
                 wkid=(lj.get('spatialReference') or {}).get('wkid'), version=(lj.get('store') or {}).get('version'),
                 rgb=any((a.get('name') or '').upper() == 'RGB' for a in lj.get('attributeStorageInfo') or []))
        np = lj.get('nodePages')
        if np:
            _, pg = get(lu + '/nodepages/0?f=json')
            obb = pg['nodes'][0]['obb']
            o['lon'], o['lat'] = obb['center'][0], obb['center'][1]
            hs = obb['halfSize']; f = 1.0
            wk = (lj.get('spatialReference') or {}).get('latestWkid') or o['wkid']
            if wk and wk not in (4326, 4490, 4674, 4269, 4979):
                from pyproj import CRS, Transformer
                crs = CRS.from_epsg(wk); f = crs.axis_info[0].unit_conversion_factor
                o['lon'], o['lat'] = Transformer.from_crs(crs, 4326, always_xy=True).transform(obb['center'][0], obb['center'][1])
            o['km2'] = round(4 * hs[0] * hs[1] * f * f / 1e6, 2)
        else:
            e = (lj.get('store') or {}).get('extent')
            if e and abs(e[0]) <= 180:
                lat = (e[1] + e[3]) / 2
                o['lon'], o['lat'] = (e[0] + e[2]) / 2, lat
                o['km2'] = round(abs(e[2] - e[0]) * 111.32 * math.cos(math.radians(lat)) * abs(e[3] - e[1]) * 110.57, 2)
        o['tested'] = 'ok'
    except Exception as ex:
        o['tested'] = 'fail:' + str(ex)[:80]
    return o
urls = [l.split()[0] for l in open(sys.argv[1], encoding='utf8') if l.strip()]
with open(sys.argv[2], 'w', encoding='utf8') as f, cf.ThreadPoolExecutor(int(sys.argv[3]) if len(sys.argv) > 3 else 12) as ex:
    for o in ex.map(probe, urls): f.write(json.dumps(o, ensure_ascii=False) + '\n')
