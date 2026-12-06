import json, re, collections
rows = json.load(open('data/rowsg.json', encoding='utf8'))
BAD = re.compile(r'quarr|mine\b|mining|\bpit\b|solar|landfill|wind ?farm|dam\b|test|demo|sample|golf|farm|forest|glacier|volcan|river|creek|lake|canyon|mountain|mtn|beach|coast|cliff|island|park\b|nationalpark|\bPN\b|vineyard|tailings|stockpile|construction|bridge|tunnel|pipeline|corridor|substation|powerline|utility|reservoir|airport|splat|gaussian|cave|ruin|excavat|archae|lidar|dsm|dtm|terrain|1943|1978|19[0-6]\d', re.I)
KNOWN = re.compile(r'praha2023|Valencia_municipio|riga|dijon|CACP|\bcham\b|Wellington|passau|cottbus|sunshine|brest|auckland|horizon|karlsruhe|melbourne|mesa|koeln|k[oö]ln|vaasa|tallinn|nottingham|geneve|brisbane_2018|nice', re.I)
out = []
for r in rows:
    a = r.get('area') or 0
    t = (r.get('title') or '') + ' ' + (r.get('owner') or '')
    r['splat'] = bool(re.search(r'splat|3dgs', t, re.I))
    if a < 3 or a > 20000: continue
    if r['format'] == 'i3s' and (r.get('layerType') != 'IntegratedMesh' or not r.get('textured')): continue
    if r['format'] == '3dtiles' and not r.get('textured') and not r['splat']: continue
    r['bad'] = bool(BAD.search(t)) and not r['splat']
    r['known'] = bool(KNOWN.search(t))
    out.append(r)
json.dump(out, open('data/cand.json', 'w', encoding='utf8'), ensure_ascii=False)
print(len(out), sum(not r['bad'] and not r['known'] for r in out))
print(collections.Counter(r['cc'] for r in out if not r['bad'] and not r['known']).most_common())
