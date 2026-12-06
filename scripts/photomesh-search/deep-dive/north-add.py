"""north-add.py: append/replace records in search3/europe/sub-north.json (keyed by url), rewriting the whole file.
usage: python -I north-add.py records.json   (a JSON array of records in the BRIEF.md schema)"""
import json, sys, os
S = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
out = os.path.join(S, 'search3', 'europe', 'sub-north.json')
cur = json.load(open(out, encoding='utf8')) if os.path.exists(out) else []
new = json.load(open(sys.argv[1], encoding='utf8'))
idx = {r['url']: i for i, r in enumerate(cur)}
for r in new:
    if r['url'] in idx: cur[idx[r['url']]] = r
    else: idx[r['url']] = len(cur); cur.append(r)
json.dump(cur, open(out, 'w', encoding='utf8'), ensure_ascii=False, indent=1)
print(len(cur), 'records in', out)
