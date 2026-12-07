#!/bin/sh
# ArcGIS Online anonymous item search. Usage: agol-search.sh "<q>" [bbox xmin,ymin,xmax,ymax] [num]
# Prints: id | type | title | owner | url
q=$1; bbox=$2; num=${3:-100}
curl -s -m 40 -G "https://www.arcgis.com/sharing/rest/search" --data-urlencode "q=$q" ${bbox:+--data-urlencode "bbox=$bbox"} --data-urlencode "num=$num" --data-urlencode "f=json" |
node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{try{const j=JSON.parse(s);console.error('total',j.total);for(const r of j.results||[])console.log([r.id,r.type,r.title,r.owner,r.url||''].join(' | '))}catch(e){console.error('bad json')}})"
