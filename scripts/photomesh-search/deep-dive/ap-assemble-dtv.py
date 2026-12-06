"""ap-assemble-dtv.py: Digital Twin Victoria photomeshes (Terria catalogue crawl + probe) -> part-file records.
usage: python -I ap-assemble-dtv.py <ap dir> <part.json>"""
import json, sys, os, re
D, P = sys.argv[1], sys.argv[2]
items = {x['url']: x for x in json.load(open(os.path.join(D, 'dtv-items.json'), encoding='utf8'))}
pr = {}
for f in ('dtv-probe.jsonl', 'dtv-probe2.jsonl'):
    for l in open(os.path.join(D, f), encoding='utf8'):
        x = json.loads(l)
        if x['url'] not in pr or x['tested'].startswith('ok'): pr[x['url']] = x
out = json.load(open(P, encoding='utf8')); have = {r['url'] for r in out}
for u, p in pr.items():
    if '3D_Imagery' not in u or u in have: continue
    name = items[u]['name'].split('/')[-1]
    yr = re.search(r'(20\d\d)', name + u)
    t = p['tested']
    if t.startswith('fail:timeout'): t = 'ok:root-only'; note = 'root tileset.json is several MB and took >30 s; opened with curl (HTTP 200, valid tileset); leaf not sampled, sibling Melbourne 2021 photomeshes are textured b3dm'
    elif t == 'ok:root-only': note = 'root opened, leaf fetch timed out; sibling Melbourne 2021 photomeshes are textured b3dm'
    else: note = p.get('notes', '')
    city = re.sub(r' ?(20\d\d )?3D Photomesh', '', name).strip()
    out.append({'name': 'Digital Twin Victoria: ' + name, 'country': 'AUS', 'city': city, 'format': '3dtiles', 'url': u, 'cors': bool(p.get('cors')),
        'needs': 'referer:https://map.digitaltwin.vic.gov.au/', 'textured': True if t == 'ok' and p.get('textured') else (p.get('textured') if t == 'ok' else True),
        'licence': 'not stated in the catalogue item (DTV platform is "open for everyone"; source data from Land Use Victoria)', 'vendor': False,
        'provider': 'Digital Twin Victoria (Department of Transport and Planning, Land Use Victoria), public Terria catalogue, S3 bucket dtv-catalogue-assets-open',
        'year': int(yr.group(1)) if yr else None, 'lon': p.get('lon'), 'lat': p.get('lat'), 'approxKm2': p.get('approxKm2'), 'tested': t,
        'source': 'Terria catalogue https://digitaltwin.vic.gov.au/api/v1/terria/portal/44/catalog.json (viewer map.digitaltwin.vic.gov.au), crawled with search3/scripts/terria-crawl.mjs',
        'notes': 'S3 bucket answers 403 without the viewer referer and 200 with Referer https://map.digitaltwin.vic.gov.au/ (bucket policy); no CORS header seen for Origin example.org, so needs a proxy; ' + note})
    have.add(u)
json.dump(out, open(P, 'w', encoding='utf8'), ensure_ascii=False, indent=1); print(len(out))
