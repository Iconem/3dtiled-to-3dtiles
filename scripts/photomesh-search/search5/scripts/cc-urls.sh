#!/bin/sh
# Pull URLs matching a host pattern from several Common Crawl CDX indexes (anonymous). Usage: cc-urls.sh <url-pattern> <out.txt> [collections...]
# Example: cc-urls.sh 'cloud.pix4d.com/*' work/cc-pix4d.txt CC-MAIN-2026-47 CC-MAIN-2026-30
pat="$1"; out="$2"; shift 2
for c in "$@"; do
  curl -s --max-time 120 "https://index.commoncrawl.org/$c-index?url=$(printf %s "$pat" | sed 's/\*/%2A/g')&output=json&fl=url&limit=20000" | grep -o '"url": "[^"]*"' | sed 's/"url": "//; s/"$//'
  sleep 2
done | sort -u > "$out"
wc -l "$out"
