"""probe.py: test I3S SceneServer or 3D Tiles tileset URLs.
usage: python -I probe.py in.txt out.jsonl   (in.txt: one URL per line, optional '\t'name)
"""
import json, sys, urllib.request, urllib.parse, concurrent.futures as cf, math, struct, re, ssl
CTX = ssl.create_default_context(); CTX.check_hostname=False; CTX.verify_mode=ssl.CERT_NONE
UA = {'User-Agent': 'Mozilla/5.0 (tileset-probe)', 'Origin': 'https://example.com'}
def get(u, n=None, timeout=40):
    u = urllib.parse.quote(u, safe=':/?&=%~+,;@!$()*#')
    h = dict(UA)
    if n: h['Range'] = 'bytes=0-%d' % (n-1)
    r = urllib.request.urlopen(urllib.request.Request(u, headers=h), timeout=timeout, context=CTX)
    data = r.read() if n is None else r.read(n)
    return r.status, dict((k.lower(), v) for k, v in r.headers.items()), data
def jget(u):
    s, h, d = get(u)
    if d[:2] == b'\x1f\x8b':
        import gzip; d = gzip.decompress(d)
    return s, h, json.loads(d.decode('utf-8', 'replace'))
def addq(u, q):
    return u + ('&' if '?' in u else '?') + q
def i3s(url):
    o = {'format': 'i3s'}
    base = re.sub(r'/layers/\d+/?$', '', url.split('?')[0].rstrip('/'))
    s, h, sj = jget(addq(base, 'f=json'))
    if 'error' in sj: return dict(o, tested='fail:' + str(sj['error'].get('message') or sj['error'].get('code')))
    lays = sj.get('layers') or []
    lid = lays[0].get('id', 0) if lays else 0
    lu = base + '/layers/%s' % lid
    s, h, lj = jget(addq(lu, 'f=json'))
    if 'error' in lj: return dict(o, tested='fail:' + str(lj['error'].get('message')))
    sr = lj.get('spatialReference') or {}
    o.update(url=lu, layerType=lj.get('layerType'), version=(lj.get('store') or {}).get('version') or lj.get('version'),
             wkid=sr.get('latestWkid') or sr.get('wkid'), vcs=sr.get('vcsWkid'),
             nodePages=bool(lj.get('nodePages')), textured=bool(lj.get('textureSetDefinitions')) or bool((lj.get('store') or {}).get('textureEncoding')),
             cors=bool(h.get('access-control-allow-origin')), lname=lj.get('name'),
             nodesPerPage=(lj.get('nodePages') or {}).get('nodesPerPage'))
    fe = lj.get('fullExtent') or {}
    if fe: o['extent'] = [fe.get('xmin'), fe.get('ymin'), fe.get('xmax'), fe.get('ymax'), (fe.get('spatialReference') or {}).get('wkid')]
    o['tested'] = 'ok'
    return o
def ecef2ll(x, y, z):
    a = 6378137.0; e2 = 6.69437999014e-3
    lon = math.atan2(y, x); p = math.hypot(x, y); lat = math.atan2(z, p*(1-e2))
    for _ in range(5):
        N = a/math.sqrt(1-e2*math.sin(lat)**2); h = p/math.cos(lat)-N; lat = math.atan2(z, p*(1-e2*N/(N+h)))
    return math.degrees(lon), math.degrees(lat)
def glb_has_images(d):
    i = d.find(b'glTF')
    if i < 0: return None
    if len(d) < i+20: return None
    clen = struct.unpack('<I', d[i+12:i+16])[0]
    js = d[i+20:i+20+clen]
    try: g = json.loads(js.decode('utf8', 'replace'))
    except Exception: return bool(re.search(rb'"images"\s*:\s*\[\s*\{', js))
    return bool(g.get('images')) or bool(g.get('textures'))
def first_content(t):
    st = [t]
    while st:
        n = st.pop(0)
        c = n.get('content') or (n.get('contents') or [None])[0]
        if c and (c.get('uri') or c.get('url')): return c.get('uri') or c.get('url'), n
        st.extend(n.get('children') or [])
    return None, None
def tiles(url, depth=0):
    o = {'format': '3dtiles', 'url': url}
    s, h, tj = jget(url)
    o['cors'] = bool(h.get('access-control-allow-origin'))
    root = tj['root']; bv = root.get('boundingVolume', {})
    o['version'] = (tj.get('asset') or {}).get('version')
    try:
        if 'region' in bv:
            r = bv['region']; o['lon'] = math.degrees((r[0]+r[2])/2); o['lat'] = math.degrees((r[1]+r[3])/2)
            o['size_km'] = round(abs(r[2]-r[0])*6371*math.cos((r[1]+r[3])/2), 2)
        elif 'box' in bv:
            b = bv['box']; T = root.get('transform')
            x, y, z = b[0], b[1], b[2]
            if T: x, y, z = T[0]*x+T[4]*y+T[8]*z+T[12], T[1]*x+T[5]*y+T[9]*z+T[13], T[2]*x+T[6]*y+T[10]*z+T[14]
            if math.sqrt(x*x+y*y+z*z) > 6e6: o['lon'], o['lat'] = ecef2ll(x, y, z)
            o['size_km'] = round(2*math.sqrt(sum(v*v for v in b[3:6]))/1000, 2)
        elif 'sphere' in bv:
            sp = bv['sphere']; T = root.get('transform'); x, y, z = sp[:3]
            if T: x, y, z = T[0]*x+T[4]*y+T[8]*z+T[12], T[1]*x+T[5]*y+T[9]*z+T[13], T[2]*x+T[6]*y+T[10]*z+T[14]
            if math.sqrt(x*x+y*y+z*z) > 6e6: o['lon'], o['lat'] = ecef2ll(x, y, z)
            o['size_km'] = round(2*sp[3]/1000, 2)
    except Exception as e: o['bverr'] = str(e)
    o['wkid'] = 4978
    uri, n = first_content(root)
    o['textured'] = None
    k = 0
    while uri and k < 4:
        k += 1
        cu = urllib.parse.urljoin(url, uri)
        if '?' in url and '?' not in uri:
            cu = cu + '?' + url.split('?', 1)[1]
        try:
            s2, h2, d = get(cu)
        except Exception as e:
            o['content_err'] = str(e)[:80]; break
        if d[:2] == b'\x1f\x8b':
            import gzip; d = gzip.decompress(d)
        if d[:1] == b'{':
            sub = json.loads(d.decode('utf8', 'replace')); uri, n = first_content(sub['root']); url = cu; continue
        o['content_magic'] = d[:4].decode('latin1')
        if d[:4] in (b'pnts',): o['textured'] = False; o['pointcloud'] = True
        else: o['textured'] = glb_has_images(d)
        break
    o['tested'] = 'ok'
    return o
def probe(line):
    parts = line.rstrip('\n').split('\t'); url = parts[0].strip(); name = parts[1] if len(parts) > 1 else ''
    try:
        if 'SceneServer' in url: r = i3s(url)
        else: r = tiles(url)
    except Exception as e:
        r = {'url': url, 'tested': 'fail:' + type(e).__name__ + ' ' + str(e)[:100]}
    r.setdefault('url', url); r['src'] = url; r['name'] = name
    return r
if __name__ == '__main__':
    lines = [l for l in open(sys.argv[1], encoding='utf8') if l.strip() and not l.startswith('#')]
    with open(sys.argv[2], 'w', encoding='utf8') as f, cf.ThreadPoolExecutor(int(sys.argv[3]) if len(sys.argv) > 3 else 24) as ex:
        for r in ex.map(probe, lines):
            f.write(json.dumps(r, ensure_ascii=False) + '\n'); f.flush()
