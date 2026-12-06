"""ckan-res-scan.py: query one CKAN portal with several free-text queries and print resource URLs that look streamable
(tileset json, SceneServer, COPC, EPT, Potree). usage: python -I ckan-res-scan.py <api base e.g. https://www.geospatial.jp/ckan/api/3> <q1> [q2 ...]"""
import sys, json, urllib.request, urllib.parse, re
api = sys.argv[1]; sys.stdout.reconfigure(encoding='utf8')
LOOK = re.compile(r'tileset[^/]*\.json|SceneServer|\.copc\.laz|ept\.json|cloud\.js|metadata\.json|/3dtiles|3d-?tiles|potree', re.I)
seen = set()
for q in sys.argv[2:]:
    start = 0
    while start < 1000:
        u = api + '/action/package_search?' + urllib.parse.urlencode({'q': q, 'rows': 100, 'start': start})
        try: d = json.load(urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0 (ckan-scan)'}), timeout=60))['result']
        except Exception as e: print('ERR', q, e, file=sys.stderr); break
        for p in d['results']:
            for r in p.get('resources', []):
                ru = r.get('url') or ''
                if LOOK.search(ru) and ru not in seen:
                    seen.add(ru); print('\t'.join([ru, p.get('title', ''), p.get('license_title') or p.get('license_id') or '', (p.get('organization') or {}).get('title', '')]))
        start += 100
        if start >= d['count']: break
