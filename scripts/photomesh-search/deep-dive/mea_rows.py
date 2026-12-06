"""mea_rows.py: join located probe results with ArcGIS item metadata into mesh-rows.json and print the >=1 km2 / splat ones."""
import json, sys, os, datetime
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import known
sys.stdout.reconfigure(encoding='utf-8')
meta = {}
for f in ['scene-cand2.json', 'scene-cand.json']:
    for r in json.load(open(f, encoding='utf-8')):
        if r.get('url'): meta[known.norm(r['url'])] = dict(title=r['title'], owner=r['owner'], created=r['created'], lic=r.get('lic'), snippet=r.get('snippet'), id=r['id'])
for r in json.load(open('harvest-cand.json', encoding='utf-8')):
    meta.setdefault(known.norm(r['url']), dict(title=r['title'], owner=r['owner'], created=r['created'], lic=r.get('licenseInfo'), snippet=r.get('snippet')))
for r in json.load(open('org-new-mea.json', encoding='utf-8')):
    meta.setdefault(known.norm(r['url']), dict(title=r['title'], owner=r['owner'], created=r['created'], lic=r.get('licenseInfo'), snippet=r.get('snippet'), id=r['id']))
seen = set(); rows = []
for f in ['allmesh-located.jsonl', 'org-located.jsonl']:
    for l in open(f, encoding='utf-8'):
        r = json.loads(l); n = known.norm(r['url'])
        if n in seen or not r.get('iso3'): continue
        seen.add(n); m = meta.get(n, {})
        r.update(title=m.get('title') or r.get('name'), owner=m.get('owner', ''), year=datetime.date.fromtimestamp(m['created'] / 1000).year if m.get('created') else None, lic=m.get('lic'))
        rows.append(r)
rows.sort(key=lambda r: (r['iso3'], -(r.get('approxKm2') or 0)))
json.dump(rows, open('mesh-rows.json', 'w', encoding='utf-8'), ensure_ascii=False)
for i, r in enumerate(rows):
    if (r.get('approxKm2') or 0) >= 1 or r.get('textured') == 'splat':
        print(i, r['iso3'], '|', r.get('ncity'), '|', r.get('approxKm2'), '|', r.get('layerType'), r.get('textured'), '|', r['owner'][:22], '|', (r['title'] or '')[:50], '|', r['year'], '|', r['url'].split('/services/')[-1][:50])
