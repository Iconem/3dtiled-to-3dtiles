"""agol-selfhosted-hosts.py: discover self-hosted ArcGIS Server roots inside a bbox by reading the URLs of public
ArcGIS Online items (Map/Feature/Image/Scene services) that point outside arcgis.com.
usage: python -I agol-selfhosted-hosts.py <xmin,ymin,xmax,ymax> <out-roots.txt> [maxPagesPerType=10]
Writes one https://host/<instance>/rest/services root per line (deduplicated, appended). Anonymous, ~1 request/s."""
import sys, json, re, time, urllib.request, urllib.parse
bbox, out = sys.argv[1], sys.argv[2]
maxp = int(sys.argv[3]) if len(sys.argv) > 3 else 10
roots = set()
for t in ('Map Service', 'Feature Service', 'Image Service', 'Scene Service'):
    start = 1
    for _ in range(maxp):
        q = urllib.parse.urlencode({'q': 'type:"%s" -owner:esri' % t, 'bbox': bbox, 'num': 100, 'start': start, 'f': 'json'})
        try:
            d = json.loads(urllib.request.urlopen('https://www.arcgis.com/sharing/rest/search?' + q, timeout=30).read())
        except Exception as e:
            print('err', t, start, e); break
        for r in d.get('results', []):
            m = re.match(r'(https?://[^/]+/[^/]+/rest/services)', r.get('url') or '', re.I)
            if m and 'arcgis.com' not in m.group(1).lower(): roots.add(m.group(1).replace('http://', 'https://'))
        start = d.get('nextStart', -1)
        time.sleep(1)
        if start in (-1, 0): break
old = set(l.strip() for l in open(out, encoding='utf8')) if __import__('os').path.exists(out) else set()
with open(out, 'a', encoding='utf8') as o:
    for r in sorted(roots - old): o.write(r + '\n')
print(len(roots), 'roots,', len(roots - old), 'new')
