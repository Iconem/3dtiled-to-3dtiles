#!/bin/sh
# ap-3ddb-enum.sh: check which AIST 3DDB demo ids publish a 3D Tiles tileset (HEAD-like range GET of the first bytes).
# usage: sh ap-3ddb-enum.sh <first> <last> > out.txt     (prints "<id> <http code>" for codes 200)
seq "$1" "$2" | xargs -P 4 -I{} sh -c 'c=$(curl -s -o /dev/null -m 20 -r 0-200 -w "%{http_code}" https://gsvrg.ipri.aist.go.jp/3ddb_demo/3dtiles/{}/tileset.json); [ "$c" = 200 -o "$c" = 206 ] && echo "{} $c"'
