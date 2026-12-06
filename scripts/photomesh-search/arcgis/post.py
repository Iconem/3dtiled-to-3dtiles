import json, math, sys, re
items = {r['url'].rstrip('/'): r for r in json.load(open('data/im_all.json', encoding='utf8')) if r.get('url')}
for r in json.load(open('data/tiles3d.json', encoding='utf8')):
    if r.get('url'): items[r['url'].rstrip('/') + '/tileset.json'] = r; items[r['url'].rstrip('/')] = r
def merc2ll(x, y):
    return math.degrees(x/6378137), math.degrees(2*math.atan(math.exp(y/6378137))-math.pi/2)
rows = []
for l in open(sys.argv[1], encoding='utf8'):
    r = json.loads(l)
    if r['tested'] != 'ok': continue
    it = items.get(r['src'].rstrip('/')) or {}
    lon = lat = None; area = None
    if r['format'] == 'i3s':
        if r.get('layerType') not in ('IntegratedMesh', '3DObject'): continue
        e = r.get('extent')
        if e and None not in e[:4]:
            w = e[4]
            if w in (4326, 4490, 4258, 4283, 4167, 4269, 4619, 4612, 4674):
                lon, lat = (e[0]+e[2])/2, (e[1]+e[3])/2
                area = abs(e[2]-e[0])*111*math.cos(math.radians(lat))*abs(e[3]-e[1])*111
            elif w in (3857, 102100):
                a = merc2ll(e[0], e[1]); b = merc2ll(e[2], e[3])
                lon, lat = (a[0]+b[0])/2, (a[1]+b[1])/2
                area = abs(b[0]-a[0])*111*math.cos(math.radians(lat))*abs(b[1]-a[1])*111
        if lon is None and it.get('extent'):
            (x0, y0), (x1, y1) = it['extent']; lon, lat = (x0+x1)/2, (y0+y1)/2
            area = abs(x1-x0)*111*math.cos(math.radians(lat))*abs(y1-y0)*111
    else:
        lon, lat = r.get('lon'), r.get('lat')
        if r.get('size_km'): area = (r['size_km']/1.6)**2
    r.update(lon=lon, lat=lat, area=round(area, 2) if area else None, title=it.get('title') or r.get('name'),
             owner=it.get('owner'), licenseInfo=re.sub('<[^>]+>', ' ', it.get('licenseInfo') or '')[:200],
             access=re.sub('<[^>]+>', ' ', it.get('accessInformation') or '')[:120], tags=it.get('tags'),
             created=it.get('created'), snippet=(it.get('snippet') or '')[:150])
    rows.append(r)
json.dump(rows, open(sys.argv[2], 'w', encoding='utf8'), ensure_ascii=False)
print(len(rows))
