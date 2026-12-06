"""ap-assemble-pc.py: turn probed AGOL I3S point-cloud items (pc-all-probe.json + pc-rgb.jsonl) into part-file records.
usage: python -I ap-assemble-pc.py <ap dir> <part.json>   (appends, dedupes by url)"""
import json, sys, datetime, os, re
D, P = sys.argv[1], sys.argv[2]
L = json.load(open(os.path.join(D, 'pc-all-probe.json'), encoding='utf8'))
R = {}
for l in open(os.path.join(D, 'pc-rgb.jsonl'), encoding='utf8'):
    if l.startswith('{'): x = json.loads(l); R[x['url'].replace('/layers/0', '').rstrip('\r')] = x
def cc(lon, lat):
    B = [['GUM',144.6,13.2,145,13.7],['HKG',113.82,22.13,114.45,22.57],['TWN',119.3,21.8,122.1,25.4],['KOR',124.5,33,130,38.7],['JPN',122.9,24,146,46],['NZL',165,-48,179.9,-28],['AUS',112,-44.5,154.5,-9.5],['VNM',102.1,8.4,109.5,23.4],['IND',68,6.5,97.5,35.7]]
    for c, a, b, e, f in B:
        if a <= lon <= e and b <= lat <= f: return c
    return ''
SKIP_OWN = {'kendo_on_cr001', 'Andrew.Shakes@kiwirail.co.nz_kiwirail'}
DUP = {'NetworkWaitaki_Test_WSL1', '2023_July_Vegetation_LIDAR_layer', 'Clearwaterbay_June_Mountain_complete_WSL2'}
out = json.load(open(P, encoding='utf8')) if os.path.exists(P) else []
have = {r['url'] for r in out}
seen_title = set()
for x in sorted(L, key=lambda x: -x['km2']):
    u = x['url'].rstrip('/')
    r = R.get(u)
    if x['owner'] in SKIP_OWN or not r or r.get('verdict') != 'colour' or (r.get('rgbStd') or 0) < 1000 or x['km2'] < 2: continue
    if any(d in u for d in DUP) or 'merri-bek.vic.gov.au_merri_bek' in x['owner']: continue
    lay = u + '/layers/0'
    if lay in have: continue
    e = x['extent']; lon = round((e[0][0] + e[1][0]) / 2, 5); lat = round((e[0][1] + e[1][1]) / 2, 5)
    mms = bool(re.search(r'MMS|MetroHD|mm_point', x['title'] or '', re.I))
    out.append({'name': x['title'], 'country': cc(lon, lat), 'city': '', 'format': 'i3s', 'url': lay, 'cors': bool(x.get('cors')), 'needs': '',
        'textured': 'rgb-points', 'licence': (re.sub('<[^>]+>', ' ', x.get('licenseInfo') or '').strip()[:200] or 'not stated'),
        'vendor': bool(re.search('eagle|awesome3D|Portcoast|ceci|demo', x['owner'], re.I)), 'provider': 'ArcGIS Online owner ' + x['owner'],
        'year': datetime.datetime.utcfromtimestamp(x['created'] / 1000).year if x.get('created') else None, 'lon': lon, 'lat': lat,
        'approxKm2': x['km2'], 'tested': 'ok', 'source': 'ArcGIS Online search type:"Scene Service" typekeywords:"PointCloud" in an Asia-Pacific bbox (search3/scripts/agol-region-harvest.py), layer + nodepages/0 opened, RGB statistics checked',
        'notes': 'I3S PointCloud v2, %s points, RGB attribute with spread (min %s max %s)%s; approxKm2 is the item extent' % (format(int(r.get('points') or 0), ','), r.get('rgbMin'), r.get('rgbMax'), '; mobile mapping (street-level), not aerial' if mms else '')})
    have.add(lay)
json.dump(out, open(P, 'w', encoding='utf8'), ensure_ascii=False, indent=1)
print(len(out))
