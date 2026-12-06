"""agol-webscene-external.py: find 3D layers hosted OUTSIDE arcgis.com that public ArcGIS Online Web Scenes reference
(self-hosted Enterprise SceneServers, external 3D Tiles tileset.json, point clouds).
usage: python -I agol-webscene-external.py <xmin,ymin,xmax,ymax | -> <out.jsonl> [maxItems=3000] [extra query terms]
(bbox '-' = no bbox; extra terms are ANDed to the type filter, e.g. '(Milano OR Torino)')
Searches type:"Web Scene" within the bbox, skips items whose extent spans > 10 degrees, reads each item's /data JSON
and prints every operational layer URL whose host is not *.arcgis.com. Anonymous, 6 parallel requests."""
import sys, json, re, time, urllib.request, urllib.parse, concurrent.futures as cf
bbox, out = sys.argv[1], sys.argv[2]
maxi = int(sys.argv[3]) if len(sys.argv) > 3 else 3000
extra = sys.argv[4] if len(sys.argv) > 4 else ''
def get(u, t=30):
    try: return json.loads(urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0'}), timeout=t).read())
    except Exception as e: return {'_err': str(e)[:80]}
items, start = [], 1
while start > 0 and len(items) < maxi:
    d = get('https://www.arcgis.com/sharing/rest/search?' + urllib.parse.urlencode(dict({'q': 'type:"Web Scene"' + (' AND ' + extra if extra else ''), 'num': 100, 'start': start, 'f': 'json'}, **({'bbox': bbox} if bbox != '-' else {}))))
    for r in d.get('results', []):
        e = r.get('extent') or []
        if e and abs(e[1][0] - e[0][0]) < 10 and abs(e[1][1] - e[0][1]) < 10: items.append(r)
    start = d.get('nextStart', -1); time.sleep(0.5)
    if start == -1 or not d.get('results'): break
print(len(items), 'web scenes with local extent')
def walk(layers, acc):
    for l in layers or []:
        u = l.get('url') or ''
        if u and not re.search(r'arcgis\.com|arcgisonline\.com', u, re.I): acc.append({'layerType': l.get('layerType'), 'title': l.get('title'), 'url': u})
        walk(l.get('layers'), acc)
def scan(r):
    d = get('https://www.arcgis.com/sharing/rest/content/items/%s/data?f=json' % r['id'])
    acc = []
    walk(d.get('operationalLayers'), acc)
    walk((d.get('baseMap') or {}).get('baseMapLayers'), acc)
    return [{'scene': r['id'], 'sceneTitle': r['title'], 'owner': r.get('owner'), **a} for a in acc]
with open(out, 'a', encoding='utf8') as o, cf.ThreadPoolExecutor(6) as ex:
    for res in ex.map(scan, items):
        for a in res: o.write(json.dumps(a, ensure_ascii=False) + '\n')
