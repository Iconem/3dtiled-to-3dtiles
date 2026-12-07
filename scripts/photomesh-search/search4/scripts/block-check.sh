#!/bin/bash
# Characterise how a host answers from here: DNS, TCP 80/443, TLS, HTTP status, server header, page title, block markers.
# Usage: block-check.sh host-or-url ...   (no proxies, no retries beyond one request per scheme)
for a in "$@"; do
  h=${a#*://}; h=${h%%/*}; path=/${a#*://$h/}; [ "$a" = "$h" ] && path=/
  ip=$(nslookup "$h" 2>/dev/null | awk '/^Name:/{f=1;next} f&&/Address/{print $NF; exit}')
  t80=$(timeout 6 bash -c "exec 3<>/dev/tcp/$h/80" 2>/dev/null && echo open || echo drop)
  t443=$(timeout 6 bash -c "exec 3<>/dev/tcp/$h/443" 2>/dev/null && echo open || echo drop)
  for s in https http; do
    out=$(curl -s -m 15 -A "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" -D - -o /tmp/bc.body -w "\n%{http_code}" "$s://$h$path" 2>&1)
    code=$(echo "$out" | tail -1); srv=$(echo "$out" | grep -i '^server:' | head -1 | tr -d '\r' | cut -c9-40)
    loc=$(echo "$out" | grep -i '^location:' | head -1 | tr -d '\r' | cut -c11-80)
    title=$(grep -oiE '<title>[^<]{0,60}' /tmp/bc.body 2>/dev/null | head -1 | cut -c8-)
    mark=$(grep -oiE 'you have been blocked|access denied|geo|forbidden|not available in your|Request Rejected|incapsula|akamai|imperva|F5|support ID' /tmp/bc.body 2>/dev/null | sort -u | tr '\n' ',' | cut -c1-60)
    echo -e "$h\t${ip:-nxdomain}\t80:$t80 443:$t443\t$s\t$code\t$srv\t$loc\t$title\t$mark"
    rm -f /tmp/bc.body
  done
done
