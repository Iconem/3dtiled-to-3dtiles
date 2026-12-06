"""mea_locate.py: add WGS84 centre/area to probe results (I3S via layer extent, 3D Tiles via probe-3dtiles output)
and the nearest-city country. usage: python -I mea_locate.py probe.jsonl [probe3dtiles.jsonl] > located.jsonl"""
import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import nearest, mea_countries as m, mea_i3s_extent as ex
t3 = {}
if len(sys.argv) > 2:
    for l in open(sys.argv[2], encoding='utf-8'):
        r = json.loads(l); t3[r['url']] = r
sys.stdout.reconfigure(encoding='utf-8')
for l in open(sys.argv[1], encoding='utf-8'):
    r = json.loads(l)
    if r.get('tested') != 'ok': continue
    if r['format'] == 'i3s':
        try: r.update({k: v for k, v in ex.ext(r['url']).items() if k != 'url'})
        except Exception as e: r['extErr'] = str(e)[:60]
    elif r['url'] in t3:
        p = t3[r['url']]; r.update(lon=p.get('lon'), lat=p.get('lat'), approxKm2=p.get('approxKm2'), textured=p.get('textured'), t3notes=p.get('notes'))
    if r.get('lon') is not None and abs(r['lon']) <= 180:
        cc, city, km = nearest.nearest(r['lon'], r['lat']); r['cc2'] = cc; r['iso3'] = m.MEA.get(cc); r['ncity'] = city
    print(json.dumps(r, ensure_ascii=False))
