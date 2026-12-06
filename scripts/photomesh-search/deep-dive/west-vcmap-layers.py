"""west-vcmap-layers.py: list tileset/pointcloud layers (name, type, url) from a VC Map style config.json.
usage: python -I west-vcmap-layers.py <config.json file> <base url of the app>
Walks the JSON for objects that carry a "url" ending in tileset.json (or a pointcloud type) and prints
type, name/title and the absolute URL. No network access."""
import sys, json, urllib.parse
cfg, base = json.load(open(sys.argv[1], encoding='utf8')), sys.argv[2]
seen = set()
def walk(o):
    if isinstance(o, dict):
        u = o.get('url')
        if isinstance(u, str) and ('tileset.json' in u or 'pointcloud' in str(o.get('type', '')).lower()):
            a = urllib.parse.urljoin(base, u)
            if a not in seen:
                seen.add(a); t = o.get('properties', {}).get('title') if isinstance(o.get('properties'), dict) else None
                print('%s\t%s\t%s' % (o.get('type'), t or o.get('title') or o.get('name'), a))
        for v in o.values(): walk(v)
    elif isinstance(o, list):
        for v in o: walk(v)
walk(cfg)
