"""sub_add.py: append records (JSON lines on stdin) to a sub-*.json array, de-duplicating by url, rewriting the whole file.
usage: python -I sub_add.py <out.json> < records.jsonl
Missing fields are filled with defaults so every record has the BRIEF.md field set."""
import sys, json, os
F = ['name', 'country', 'city', 'format', 'url', 'cors', 'needs', 'textured', 'licence', 'vendor', 'provider', 'year', 'lon', 'lat', 'approxKm2', 'tested', 'source', 'notes']
out = sys.argv[1]
arr = json.load(open(out, encoding='utf8')) if os.path.exists(out) else []
seen = {r['url'] for r in arr}
for l in sys.stdin:
    l = l.strip()
    if not l: continue
    r = json.loads(l)
    rec = {k: r.get(k, '' if k not in ('cors', 'vendor') else False) for k in F}
    if rec['url'] in seen: continue
    seen.add(rec['url']); arr.append(rec)
json.dump(arr, open(out, 'w', encoding='utf8'), ensure_ascii=False, indent=1)
print(len(arr), 'records')
