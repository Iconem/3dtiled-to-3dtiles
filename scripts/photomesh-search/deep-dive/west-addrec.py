"""west-addrec.py: append (or replace by url) records in a JSON-array results file, rewriting it whole (atomic).
usage: python -I west-addrec.py <out.json> '<record JSON or JSON array of records>'
Missing BRIEF.md fields are filled with defaults. No network access. (west = the FR/BE/LU/NL/CH/MC Europe sub-search)
"""
import sys, json, os
FIELDS = dict(name='', country='', city='', format='3dtiles', url='', cors=None, needs='', textured=None, licence='not stated',
              vendor=False, provider='', year=None, lon=None, lat=None, approxKm2=None, tested='', source='', notes='')
out, recs = sys.argv[1], json.loads(sys.argv[2])
recs = recs if isinstance(recs, list) else [recs]
data = json.load(open(out, encoding='utf8')) if os.path.exists(out) else []
for rec in recs:
    r = {**FIELDS, **rec}
    data = [d for d in data if d.get('url') != r['url']] + [r]
tmp = out + '.tmp'
json.dump(data, open(tmp, 'w', encoding='utf8'), ensure_ascii=False, indent=1)
os.replace(tmp, out)
print(len(data), 'records')
