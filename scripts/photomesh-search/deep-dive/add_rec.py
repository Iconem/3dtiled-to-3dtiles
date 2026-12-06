"""add_rec.py: append (or replace by url) records in a part file. usage: python -I add_rec.py part.json rec.json|-  (object or array)"""
import sys, json, os
p = sys.argv[1]
cur = json.load(open(p, encoding='utf8')) if os.path.exists(p) else []
new = json.load(sys.stdin if sys.argv[2] == '-' else open(sys.argv[2], encoding='utf8'))
new = new if isinstance(new, list) else [new]
urls = {r['url'] for r in new}
cur = [r for r in cur if r['url'] not in urls] + new
json.dump(cur, open(p, 'w', encoding='utf8'), ensure_ascii=False, indent=1)
print(len(cur), 'records')
