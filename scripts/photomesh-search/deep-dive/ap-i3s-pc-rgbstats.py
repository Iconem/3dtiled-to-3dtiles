"""ap-i3s-pc-rgbstats.py (asia-pacific agent): check whether an I3S PointCloud layer's RGB attribute holds colours, using the
layer's statistics resource (layers/0/statistics/<RGB key>), since RGB buffers are LEPCC-compressed.
usage: python -I ap-i3s-pc-rgbstats.py <layerUrl>...
Prints one JSON line per layer: points, rgbMin/rgbMax/rgbStd, verdict ('colour' when min<max and stddev>0; treat stddev<1000 as doubtful)."""
import sys, json, urllib.request, urllib.parse, ssl, gzip
CTX = ssl.create_default_context(); CTX.check_hostname = False; CTX.verify_mode = ssl.CERT_NONE
H = {'User-Agent': 'Mozilla/5.0 (i3s-probe)', 'Origin': 'https://example.org'}
def get(u):
    u = urllib.parse.quote(u, safe=":/?&=%~+,;@!$()*#")
    d = urllib.request.urlopen(urllib.request.Request(u, headers=H), timeout=60, context=CTX).read()
    return json.loads(gzip.decompress(d) if d[:2] == b'\x1f\x8b' else d)
for lu in sys.argv[1:]:
    lu = lu.strip().split('?')[0].rstrip('/')
    if '/layers/' not in lu: lu += '/layers/0'
    o = {'url': lu}
    try:
        lj = get(lu + '?f=json')
        key = next((a['key'] for a in lj.get('attributeStorageInfo', []) if a.get('name') == 'RGB'), None)
        if key is None: o['verdict'] = 'no RGB attribute'
        else:
            s = get('%s/statistics/%s?f=json' % (lu, key)).get('stats', {})
            o.update(points=s.get('count'), rgbMin=s.get('min'), rgbMax=s.get('max'), rgbStd=s.get('stddev'),
                     verdict='colour' if (s.get('max') or 0) > (s.get('min') or 0) and (s.get('stddev') or 0) > 0 else 'no colour')
    except Exception as e:
        o['error'] = type(e).__name__ + ' ' + str(e)[:100]
    print(json.dumps(o), flush=True)
