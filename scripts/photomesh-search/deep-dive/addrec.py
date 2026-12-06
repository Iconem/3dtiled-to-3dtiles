"""addrec.py: append one record (JSON object given as argv[2]) to a JSON-array file (argv[1]), rewriting it whole.
usage: python -I addrec.py out.json '{"name":...}'   Replaces an existing record with the same url.
"""
import sys, json, os
f, rec = sys.argv[1], json.loads(sys.argv[2])
d = json.load(open(f, encoding='utf8')) if os.path.exists(f) else []
d = [r for r in d if r.get('url') != rec.get('url')] + [rec]
json.dump(d, open(f, 'w', encoding='utf8'), ensure_ascii=False, indent=1)
print(len(d), 'records')
