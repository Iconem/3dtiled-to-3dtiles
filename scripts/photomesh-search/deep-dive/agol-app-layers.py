"""agol-app-layers.py: resolve ArcGIS Online app / webscene item ids to the scene layers they reference.
usage: python -I agol-app-layers.py <itemid-or-experience-url> [...] [--portal https://www.arcgis.com]
Follows Experience Builder (config.json via item resources) / Web AppBuilder / StoryMap data -> webscene/webmap ids,
then prints every operationalLayers url with its layerType and title. Anonymous only."""
import sys, json, re, urllib.request
sys.stdout.reconfigure(encoding="utf8", errors="replace")
P = 'https://www.arcgis.com'
args = [a for a in sys.argv[1:]]
if '--portal' in args:
    i = args.index('--portal'); P = args[i+1]; del args[i:i+2]
def j(u):
    try:
        return json.loads(urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0'}), timeout=30).read().decode('utf8', 'replace'))
    except Exception as e:
        return {'_err': str(e)[:80]}
seen = set()
def item(iid, depth=0):
    if iid in seen or depth > 3: return
    seen.add(iid)
    info = j(f'{P}/sharing/rest/content/items/{iid}?f=json')
    t = info.get('type'); print('  ' * depth + f'[{t}] {info.get("title")} {iid} {info.get("url") or ""} {info.get("_err") or info.get("error",{}).get("message","") if isinstance(info.get("error"),dict) else ""}')
    data = j(f'{P}/sharing/rest/content/items/{iid}/data?f=json')
    if t == 'Web Experience' or 'pages' in data:
        cfg = j(f'{P}/sharing/rest/content/items/{iid}/resources/config/config.json?f=json')
        if '_err' not in cfg: data = cfg
    if t in ('Web Scene', 'Web Map'):
        def walk(ls, d):
            for l in ls or []:
                print('  ' * d + f'  - {l.get("layerType")} | {l.get("title")} | {l.get("url") or l.get("itemId") or ""}')
                walk(l.get('layers'), d + 1)
        walk(data.get('operationalLayers'), depth)
        return
    for m in sorted(set(re.findall(r'"(?:itemId|webmap|webscene|id)"\s*:\s*"([0-9a-f]{32})"', json.dumps(data)))):
        item(m, depth + 1)
for a in args:
    m = re.search(r'([0-9a-f]{32})', a)
    if m: item(m.group(1))
