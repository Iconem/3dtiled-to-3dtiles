"""agol-region-harvest.py: page through an ArcGIS Online search (optionally within a bbox) and keep every item.

usage: python -I agol-region-harvest.py '<query>' <out.jsonl> [xmin,ymin,xmax,ymax]
Examples:
  'type:"Scene Service" AND typekeywords:"IntegratedMesh"'  60,-50,180,55
  'type:"3DTiles Service"'   (no bbox: these items often carry no extent)
Anonymous public search only, one request at a time.
"""
import sys, json, time, urllib.request, urllib.parse
q, out = sys.argv[1], sys.argv[2]
bbox = sys.argv[3] if len(sys.argv) > 3 else None
fo = open(out, 'a', encoding='utf8')
for order in ('asc', 'desc'):  # the API stops at 10000; two orders cover up to 20000
    start = 1
    while 0 < start <= 9901:
        p = {'q': q, 'num': 100, 'start': start, 'f': 'json', 'sortField': 'created', 'sortOrder': order}
        if bbox: p['bbox'] = bbox
        u = 'https://www.arcgis.com/sharing/rest/search?' + urllib.parse.urlencode(p)
        r = None
        for i in range(3):
            try: r = json.load(urllib.request.urlopen(u, timeout=60)); break
            except Exception: time.sleep(3)
        if not r: break
        for it in r.get('results', []):
            fo.write(json.dumps({k: it.get(k) for k in ('id', 'title', 'type', 'url', 'owner', 'typeKeywords', 'created', 'extent', 'access', 'licenseInfo', 'snippet', 'tags')}, ensure_ascii=False) + '\n')
        start = r.get('nextStart', -1)
        if order == 'asc' and r.get('total', 0) <= 10000 and start < 0: break
        time.sleep(0.2)
    if r and r.get('total', 0) <= 10000: break
print('done', file=sys.stderr)
