"""add-record.py: append (or replace by url) one record in a sub-search JSON array file, rewriting it atomically.
usage: python -I add-record.py <out.json> '<record as JSON>'
Fills missing BRIEF.md fields with defaults so every record has the same keys."""
import sys, json, os
FIELDS = ['name','country','city','format','url','cors','needs','textured','licence','vendor','provider','year','lon','lat','approxKm2','tested','source','notes']
out, rec = sys.argv[1], json.loads(sys.argv[2])
rec = {k: rec.get(k, '' if k not in ('cors','vendor','textured') else None) for k in FIELDS}
arr = json.load(open(out, encoding='utf8')) if os.path.exists(out) else []
arr = [r for r in arr if r.get('url') != rec['url']] + [rec]
tmp = out + '.tmp'
json.dump(arr, open(tmp, 'w', encoding='utf8'), ensure_ascii=False, indent=1)
os.replace(tmp, out)
print(len(arr), 'records;', rec['tested'], rec['url'])
