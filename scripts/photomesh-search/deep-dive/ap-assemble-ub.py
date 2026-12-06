"""ap-assemble-ub.py: group the arcgis.ubhub.mn IntegratedMesh layers (from ags-scene-enum output) into part-file records,
one per project group (layers named <group>_<n>). usage: python -I ap-assemble-ub.py <ags-enum.tsv> <part.json>"""
import re, math, sys, json
rows = [l.rstrip('\n').split('\t') for l in open(sys.argv[1], encoding='utf8') if '\tIntegratedMesh\t' in l]
def ll(x, y): return x / 6378137 * 180 / math.pi, math.degrees(2 * math.atan(math.exp(y / 6378137)) - math.pi / 2)
G = {}
for u, t, info in rows:
    m = re.search(r'ext=([-\d.e]+),([-\d.e]+),([-\d.e]+),([-\d.e]+) wkid=(\d+)', info)
    if not m or m.group(5) != '3857': continue
    x0, y0, x1, y1 = map(float, m.groups()[:4]); a = ll(x0, y0); b = ll(x1, y1); lat = (a[1] + b[1]) / 2
    km2 = (b[0] - a[0]) * 111.32 * math.cos(math.radians(lat)) * (b[1] - a[1]) * 110.57
    host = u.split('/')[2]; name = u.split('/Hosted/')[1].split('/')[0]; g = re.sub(r'_?\d+$', '', name)
    G.setdefault((host, g), []).append((km2, u, (a[0] + b[0]) / 2, lat))
P = sys.argv[2]; out = json.load(open(P, encoding='utf8')); have = {r['url'] for r in out}
for (host, g), L in sorted(G.items(), key=lambda kv: -sum(x[0] for x in kv[1])):
    L.sort(reverse=True); km2, u, lon, lat = L[0]
    if u in have: continue
    tot = sum(x[0] for x in L)
    if host == 'arcgis.ubhub.mn':
        city = 'Ulaanbaatar' if 106.6 < lon < 107.2 and 47.7 < lat < 48.1 else ('Dalanzadgad' if 'Dalanzadgad' in g else 'Mongolia (outside Ulaanbaatar)')
        prov = 'Ulaanbaatar city ArcGIS Enterprise (arcgis.ubhub.mn, "UB hub"), Hosted folder'; cc = 'MNG'
    else:
        city = 'Seoul'; prov = 'Esri Korea portal (portal.esrikr.com), vendor demo'; cc = 'KOR'
    out.append({'name': '%s %s (%d I3S IntegratedMesh layer%s)' % (city, g, len(L), 's' if len(L) > 1 else ''), 'country': cc, 'city': city, 'format': 'i3s', 'url': u,
        'cors': True, 'needs': '', 'textured': True, 'licence': 'not stated' if cc == 'MNG' else 'vendor demo, not declared open data', 'vendor': cc == 'KOR', 'provider': prov,
        'year': None, 'lon': round(lon, 5), 'lat': round(lat, 5), 'approxKm2': round(tot, 2), 'tested': 'ok',
        'source': 'AGOL Web Scene in an Asia-Pacific bbox referencing a non-AGOL server (search3/scripts/webscene-layers.py), then the server REST directory enumerated (search3/scripts/ags-scene-enum.py)',
        'notes': 'I3S IntegratedMesh 1.10, Web Mercator, textured, nodepages open anonymously; url is the largest layer of the group; approxKm2 sums the group extents; sibling layers: ' + ', '.join(x[1].split('/Hosted/')[1].split('/')[0] for x in L[1:])[:600]})
    have.add(u)
json.dump(out, open(P, 'w', encoding='utf8'), ensure_ascii=False, indent=1); print(len(out))
