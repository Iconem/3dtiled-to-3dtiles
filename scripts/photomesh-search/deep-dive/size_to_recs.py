"""size_to_recs.py: turn i3s_size.py rows into part-file records. usage: python -I size_to_recs.py size.jsonl min_km2 source_text [hostnotes.json]
hostnotes.json (optional): {host_substring: {"provider":..., "licence":..., "notes":...}}"""
import sys, json, math, re
cities = [l.rstrip('\n').split('\t') for l in open('am/cities.tsv', encoding='utf8')]
ISO = {'US':'USA','CA':'CAN','MX':'MEX','BR':'BRA','AR':'ARG','CO':'COL','CL':'CHL','PE':'PER','PR':'PRI','EC':'ECU','UY':'URY','PY':'PRY','BO':'BOL','VE':'VEN','CR':'CRI','PA':'PAN','GT':'GTM','DO':'DOM','SV':'SLV','HN':'HND','NI':'NIC','CU':'CUB','JM':'JAM','TT':'TTO','HT':'HTI','GD':'GRD'}
hn = json.load(open(sys.argv[4], encoding='utf8')) if len(sys.argv) > 4 else {}
out = []
for l in open(sys.argv[1], encoding='utf8'):
    r = json.loads(l)
    if r.get('tested') != 'ok' or (r.get('km2') or 0) < float(sys.argv[2]) or r.get('lon') is None: continue
    if r['layerType'] == 'PointCloud' and not r.get('rgb'): continue
    if r['layerType'] not in ('IntegratedMesh', 'PointCloud'): continue
    lon, lat = r['lon'], r['lat']
    c = min(cities, key=lambda x: math.hypot((float(x[3]) - lon) * math.cos(math.radians(lat)), float(x[2]) - lat))
    host = re.match(r'https?://([^/]+)', r['src']).group(1)
    meta = next((v for k, v in hn.items() if k in host), {})
    out.append({"name": r['src'].split('/')[-2].replace('_', ' '), "country": ISO.get(c[0], c[0]), "city": c[1], "format": "i3s", "url": r['url'],
        "cors": r['cors'], "needs": "", "textured": True if r['layerType'] == 'IntegratedMesh' else 'rgb-points', "licence": meta.get('licence', 'not stated'),
        "vendor": False, "provider": meta.get('provider', host), "year": None, "lon": round(lon, 5), "lat": round(lat, 5), "approxKm2": r['km2'], "tested": "ok",
        "source": sys.argv[3], "notes": ("I3S %s %s on self-hosted ArcGIS Enterprise; area from root OBB. " % (r.get('version'), r['layerType'])) + meta.get('notes', '')})
print(json.dumps(out, ensure_ascii=False))
