import json, sys, urllib.request, concurrent.futures as cf, os
rows = json.load(open(sys.argv[1], encoding='utf8'))
cache = json.load(open('data/geocache.json', encoding='utf8')) if os.path.exists('data/geocache.json') else {}
def rg(key):
    lon, lat = map(float, key.split(','))
    u = 'https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/reverseGeocode?f=json&langCode=en&featureTypes=&location=%f,%f' % (lon, lat)
    try:
        a = json.load(urllib.request.urlopen(u, timeout=30)).get('address') or {}
        return key, {'cc': a.get('CountryCode'), 'city': a.get('City') or a.get('Subregion') or a.get('Region'), 'region': a.get('Region')}
    except Exception as e:
        return key, None
keys = set()
for r in rows:
    if r.get('lon') is not None and -180 <= r['lon'] <= 180 and -90 <= r['lat'] <= 90:
        r['gk'] = '%.3f,%.3f' % (r['lon'], r['lat']); keys.add(r['gk'])
todo = [k for k in keys if k not in cache or cache[k] is None]
with cf.ThreadPoolExecutor(8) as ex:
    for k, v in ex.map(rg, todo): cache[k] = v
json.dump(cache, open('data/geocache.json', 'w', encoding='utf8'))
for r in rows:
    g = cache.get(r.get('gk')) or {}
    r['cc'] = g.get('cc'); r['gcity'] = g.get('city'); r['gregion'] = g.get('region')
json.dump(rows, open(sys.argv[2], 'w', encoding='utf8'), ensure_ascii=False)
print(len(todo), 'geocoded')
