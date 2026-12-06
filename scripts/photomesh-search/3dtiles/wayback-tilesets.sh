#!/usr/bin/env bash
# List tileset.json-like URLs the Internet Archive has captured under given domains.
# The Wayback CDX API can match a whole domain (all subdomains) and filter by regex, which
# lets us find 3D Tiles roots on government domains without knowing the hosts first.
#
# Usage: wayback-tilesets.sh out.tsv domain1 [domain2 ...]
#   e.g. wayback-tilesets.sh wb-gov.tsv gv.at admin.ch gouv.fr gov.au
# Output TSV: domain <tab> url   (deduplicated by urlkey)
set -u
out=$1; shift
: > "$out"
for d in "$@"; do
  n=0
  for attempt in 1 2 3; do
    body=$(curl -s --max-time 240 "https://web.archive.org/cdx/search/cdx?url=${d}&matchType=domain&filter=original:.*(tileset|Cesium_Global|Production_[0-9]+|mergedTileset)\.json.*&fl=original&collapse=urlkey&limit=20000")
    if [[ "$body" == http* ]] || [[ -z "$body" ]]; then break; fi
    sleep 20   # archive "temporarily offline" page; retry
  done
  while IFS= read -r u; do [[ "$u" == http* ]] && { printf '%s\t%s\n' "$d" "$u" >> "$out"; n=$((n+1)); }; done <<< "$body"
  echo "$d: $n" >&2
  sleep 3
done
