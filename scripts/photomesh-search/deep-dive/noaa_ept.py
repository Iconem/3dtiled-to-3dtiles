"""noaa_ept.py: list NOAA coastal lidar EPT datasets (s3 noaa-nos-coastal-lidar-pds/entwine/<datum>/) and report
which carry RGB, with their bounds in lon/lat. usage: python -I noaa_ept.py out.jsonl [datum=geoid18]"""
import sys, json, re, urllib.request, concurrent.futures as cf, math
B = 'https://noaa-nos-coastal-lidar-pds.s3.amazonaws.com'
DATUM = sys.argv[2] if len(sys.argv) > 2 else 'geoid18'
x = urllib.request.urlopen(B + '/?delimiter=/&prefix=entwine/%s/' % DATUM, timeout=60).read().decode()
pre = re.findall(r'<Prefix>(entwine/%s/[^<]+)/</Prefix>' % DATUM, x)
def m2ll(x, y):
    return x / 6378137 * 180 / math.pi, (2 * math.atan(math.exp(y / 6378137)) - math.pi / 2) * 180 / math.pi
def chk(p):
    try:
        j = json.load(urllib.request.urlopen(B + '/' + p + '/ept.json', timeout=60))
    except Exception as e:
        return {'p': p, 'err': str(e)[:60]}
    dims = [d['name'] for d in j.get('schema', [])]
    b = j.get('boundsConforming') or j['bounds']
    srs = j.get('srs', {})
    o = {'p': p, 'rgb': 'Red' in dims, 'points': j.get('points'), 'srs': srs.get('horizontal') or srs.get('wkt', '')[:40]}
    if str(srs.get('horizontal')) == '3857':
        o['ll'] = m2ll(b[0], b[1]) + m2ll(b[3], b[4])
    else:
        o['bounds'] = b
    return o
with open(sys.argv[1], 'w') as f, cf.ThreadPoolExecutor(8) as ex:
    for r in ex.map(chk, pre): f.write(json.dumps(r) + '\n')
print(len(pre), file=sys.stderr)
