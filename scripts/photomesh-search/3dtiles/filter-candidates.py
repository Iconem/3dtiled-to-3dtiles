"""Reduce a raw list of URLs (TSV, URL in the first column) to probe-worthy tileset candidates.

Drops: already-known URLs (host+path, ignoring query), localhost/private hosts, templates,
spec/schema files, Cesium ion / Google / ArcGIS Online endpoints (covered elsewhere or keyed),
and anything that does not end in .json.

Usage: python -I filter-candidates.py <raw.tsv> <known-urls.txt> <out.txt>
"""
import re
import sys
from urllib.parse import urlparse, unquote

SKIP = re.compile(
    r"localhost|127\.0\.0\.1|192\.168\.|10\.\d+\.\d+\.|example\.|githubusercontent|github\.com|"
    r"cesium\.com/|cesiumjs\.org|ion\.cesium|assets\.ion|googleapis\.com|\{|\$|xxx|your|"
    r"schemas?\.|/schema|json-schema|npmjs|unpkg|jsdelivr|sandcastle|arcgis\.com",
    re.I,
)


def norm(u):
    try:
        x = urlparse(u.strip())
        return (x.netloc.lower() + unquote(x.path)).rstrip("/")
    except ValueError:
        return u.strip()


def main(raw, known_file, out_file):
    with open(known_file, encoding="utf8") as f:
        known = {norm(l) for l in f if l.strip()}
    out, seen = [], set()
    with open(raw, encoding="utf8") as f:
        for line in f:
            u = line.split("\t")[0].strip().rstrip(".")
            if SKIP.search(u) or not re.search(r"\.json(\?|$)", u):
                continue
            if re.search(r"(package|manifest|tsconfig|composer)\.json", u):
                continue
            k = norm(u)
            if k in known or k in seen:
                continue
            seen.add(k)
            out.append(u)
    with open(out_file, "w", encoding="utf8") as f:
        f.write("\n".join(out) + "\n")
    print(len(out), "candidates")


if __name__ == "__main__":
    main(*sys.argv[1:4])
