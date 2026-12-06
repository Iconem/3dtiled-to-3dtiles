"""Turn vcmap-scan.mjs TSV output into a build-part.mjs candidate list.

Keeps layers whose name says mesh / textured (photomesh or textured buildings), drops
classification layers and already-known URLs, and infers country from the host.

Usage: python -I vcmap-to-candidates.py <known-urls.txt> <out.json> <scan1.tsv> [scan2.tsv ...]
"""
import json
import re
import sys
from urllib.parse import urlparse, unquote

COUNTRY_BY_HOST = [
    (r"st-poelten|wien\.gv\.at", "AUT"), (r"sdfe", "DNK"), (r"basel|\.ch$|\.ch/", "CHE"),
    (r"manchester", "GBR"), (r"rennes", "FRA"), (r"collegno", "ITA"), (r"rotterdam|nederland|zeeland", "NLD"),
    (r"hel\.fi|tampere", "FIN"), (r"klaipeda|vilnius", "LTU"),
]
KEEP = re.compile(r"mesh|textur|photo|reality|maillage", re.I)
DROP = re.compile(r"classification|untextur|bäume|baeume|trees|plantcover|cityfurniture|solar", re.I)


def norm(u):
    x = urlparse(u.strip())
    return (x.netloc.lower() + unquote(x.path)).rstrip("/")


def main(known_file, out_file, *scans):
    with open(known_file, encoding="utf8") as f:
        known = {norm(l) for l in f if l.strip()}
    seen, out = set(), []
    for scan in scans:
        with open(scan, encoding="utf8") as f:
            for line in f:
                p = line.rstrip("\n").split("\t")
                if len(p) < 4:
                    continue
                host, base, name, url = p[:4]
                if not KEEP.search(name) or DROP.search(name):
                    continue
                k = norm(url)
                if k in known or k in seen:
                    continue
                seen.add(k)
                country = next((c for pat, c in COUNTRY_BY_HOST if re.search(pat, host)), "DEU")
                city = host.split(".")[0].replace("-", " ").title() if "virtualcitymap" in host else ""
                is_mesh = bool(re.search(r"mesh|maillage|reality|photo", name, re.I))
                year = re.search(r"(20[12]\d)", name + url)
                out.append({
                    "name": f"{city or host} {name.strip()}".strip(),
                    "country": country, "city": city, "url": url,
                    "provider": f"{host} (VC Map instance)", "year": int(year.group(1)) if year else None,
                    "source": f"{base} app config (vcmap-scan.mjs)",
                    "licence": "not stated on viewer",
                    "notes": "" if is_mesh else "textured LoD2, not photomesh",
                    "vendor": bool(re.search(r"DEMO-|aerowest|20-jahre-vcs|digitallabore|www\.virtualcitymap", url + host)),
                })
    with open(out_file, "w", encoding="utf8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print(len(out), "candidates")


if __name__ == "__main__":
    main(*sys.argv[1:])
