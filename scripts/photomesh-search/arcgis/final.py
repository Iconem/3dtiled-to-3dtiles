import json, re, os, datetime, glob, collections
sel = json.load(open('data/selected.json', encoding='utf8'))
nodes = json.load(open('data/nodes.json')) if os.path.exists('data/nodes.json') else {}
VENDOR = {'corndorff': 'Esri demo, satellite reality mesh (Vantor/Maxar)', 'asier_str': 'Esri demo', 'bconnolly_IVT5': 'Esri demo', 'khoppe_str': 'Esri demo (Leica/Hexagon capture)',
          'ffischer_str': 'Esri demo', 'kklimek_str': 'Esri demo', 'charles.staton.nearmap': 'Nearmap demo', 'steve.mulberry@nv5.com': 'NV5 demo', 'tquink_fed': 'Esri demo (Pleiades satellite)',
          'estathopoulou_str': 'Esri demo', 'ldizon_str': 'Esri demo', 'dylan.molnar_digitalglobe': 'Maxar/Vricon satellite mesh demo', 'Public_Item_Editor': 'Esri sample', 'Urban_Brooks': 'Esri Urban demo',
          'tamr3060': 'Esri demo', 'kiri_gis': 'historic + modern aerial-photo tiled models (kiri_gis)', 'jassibey': 'World Bank-style city twin model'}
def year_of(r):
    t = (r.get('title') or '') + ' ' + (r.get('lname') or '')
    m = re.findall(r'(?<!\d)(19[4-9]\d|20[0-2]\d)(?!\d)', t)
    if m: return int(m[0])
    return None
ISO={'Germany':'DEU','Switzerland':'CHE','Finland':'FIN','Lithuania':'LTU','Estonia':'EST','France':'FRA','Spain':'ESP','Brazil':'BRA','USA':'USA','United States':'USA','Japan':'JPN','China':'CHN','Israel':'ISR','South Africa':'ZAF','Australia':'AUS','Poland':'POL','United Kingdom':'GBR','Italy':'ITA','Czechia':'CZE','Taiwan':'TWN','Hong Kong':'HKG','Colombia':'COL','Canada':'CAN','Netherlands':'NLD','Denmark':'DNK','Austria':'AUT','Belgium':'BEL','Uruguay':'URY'}
out = []
for r in sel:
    lic = (r.get('licenseInfo') or '').strip() or None
    yr = year_of(r)
    cy = datetime.datetime.fromtimestamp(r['created']/1000).year if r.get('created') else None
    notes = []
    notes.append('owner=%s' % r.get('owner'))
    if r.get('owner') in VENDOR: notes.append(VENDOR[r['owner']])
    if r['format'] == 'i3s': notes.append('I3S %s' % r.get('version'))
    if r.get('splat'): notes.append('Gaussian splats in 3D Tiles (glTF, KHR_gaussian_splatting-style)')
    if r.get('area'): notes.append('~%s km2' % round(r['area']))
    n = nodes.get(r['url'])
    if n: notes.append('%d nodes' % n)
    if r['format'] == 'i3s' and r.get('wkid') not in (4326, 4490, 4258, 4283, 4167, 4269): notes.append('projected CRS (%s)' % r.get('wkid'))
    if not yr: notes.append('year unknown; published %s' % cy)
    if r.get('access'): notes.append('credits: ' + r['access'].strip()[:100])
    out.append({'name': r.get('title'), 'country': r.get('cc'), 'city': r.get('gcity'), 'format': '3dtiles' if r['format'] == '3dtiles' else 'i3s',
                'url': r['url'], 'wkid': r.get('wkid'), 'nodePages': r.get('nodePages') if r['format'] == 'i3s' else None,
                'textured': r.get('textured') if not r.get('splat') else 'splat', 'cors': r.get('cors'), 'licence': lic[:200] if lic else 'not stated',
                'year': yr, 'notes': '; '.join(notes), 'tested': 'ok', 'source': 'arcgis-online scan', 'lon': round(r['lon'], 5) if r.get('lon') is not None else None, 'lat': round(r['lat'], 5) if r.get('lat') is not None else None})
seen = {o['url'].rstrip('/').split('/layers/')[0] for o in out}
for f in sorted(glob.glob('agent*/results.json')):
    try: A = json.load(open(f, encoding='utf8'))
    except Exception as e: print('bad', f, e); continue
    for a in A:
        u = (a.get('url') or '').rstrip('/')
        key = u.split('/layers/')[0]
        if key in seen: continue
        seen.add(key)
        if 'Mesh2019_S0' in u: continue
        a = dict(a); a['country'] = ISO.get(a.get('country'), a.get('country')); a['source'] = 'web search (' + f.split(os.sep)[0].split('/')[0] + ')'
        out.append(a)
json.dump(out, open('../photomesh-world.json', 'w', encoding='utf8'), ensure_ascii=False, indent=1)
ok = [o for o in out if str(o.get('tested', '')).startswith('ok')]
print(len(out), len(ok))
print(collections.Counter(o.get('format') for o in ok))
print(collections.Counter(o.get('country') for o in ok).most_common())
