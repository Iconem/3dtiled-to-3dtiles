"""mea_webscene_layers.py: fetch the data of public Web Scene items and list their operational layer URLs
(recursing into group layers). usage: python -I mea_webscene_layers.py ws-cand.json out.jsonl"""
import sys, json, time, urllib.request, concurrent.futures as cf
def data(it):
    u = 'https://www.arcgis.com/sharing/rest/content/items/%s/data?f=json' % it['id']
    for i in range(3):
        try: return json.loads(urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0'}), timeout=40).read())
        except Exception: time.sleep(2)
    return {}
def walk(ls, out):
    for l in ls or []:
        if l.get('url'): out.append({'layerType': l.get('layerType'), 'title': l.get('title'), 'url': l.get('url')})
        walk(l.get('layers'), out)
def one(it):
    d = data(it); out = []
    walk(d.get('operationalLayers'), out)
    return {'id': it['id'], 'title': it['title'], 'owner': it['owner'], 'cc': it['cc'], 'city': it['city'], 'layers': out}
items = json.load(open(sys.argv[1], encoding='utf-8'))
with open(sys.argv[2], 'w', encoding='utf-8') as o, cf.ThreadPoolExecutor(4) as ex:
    for r in ex.map(one, items): o.write(json.dumps(r, ensure_ascii=False) + '\n')
