"""mea_filter.py: filter an agol_region.py harvest to items centred in the MEA scope, small extent, not yet known.
usage: python -I mea_filter.py in.json out.json"""
import sys, os, json, math, collections
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import known, nearest, mea_countries as m
K = known.load()
d = json.load(open(sys.argv[1], encoding='utf-8'))
out = []
for it in d:
    e = it.get('extent')
    if not e: continue
    (x0, y0), (x1, y1) = e
    if x1 - x0 > 3 or y1 - y0 > 3: continue
    lon, lat = (x0 + x1) / 2, (y0 + y1) / 2
    cc, city, km = nearest.nearest(lon, lat)
    if cc not in m.MEA: continue
    if it.get('url') and known.norm(it['url']) in K: continue
    tk = it.get('typeKeywords', [])
    kind = [k for k in tk if k in ('IntegratedMesh', 'PointCloud', '3DObject', 'Point', 'Building', '3DTiles', 'Voxel')]
    area = (x1 - x0) * 111 * math.cos(math.radians(lat)) * (y1 - y0) * 111
    out.append(dict(id=it['id'], title=it['title'], owner=it['owner'], url=it.get('url'), type=it['type'], kind=','.join(kind),
                    lon=lon, lat=lat, cc=m.MEA[cc], city=city, area=round(area, 2), created=it['created'],
                    lic=it.get('licenseInfo'), acc=it.get('accessInformation'), snippet=it.get('snippet'), tags=it.get('tags')))
json.dump(out, open(sys.argv[2], 'w', encoding='utf-8'), ensure_ascii=False)
print(len(out), collections.Counter((r['type'], r['kind']) for r in out).most_common(), file=sys.stderr)
print(collections.Counter(r['cc'] for r in out).most_common(), file=sys.stderr)
