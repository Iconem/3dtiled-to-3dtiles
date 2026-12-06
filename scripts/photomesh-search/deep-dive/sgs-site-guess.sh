#!/bin/sh
# Probe guessed SkylineGlobe Server site names on a host; print sites whose CSW answers (with record count).
# Usage: sgs-site-guess.sh <base e.g. https://cloud.skylineglobe.com/SG> name1 name2 ...
B=$1; shift
for s in "$@"; do r=$(curl -s -m 12 "$B/$s/streamer.ashx?service=CSW&request=GetRecords&version=2.0.2&resultType=hits&typeNames=csw:Record" | grep -oE 'numberOfRecordsMatched="[0-9]+"'); [ -n "$r" ] && echo "$s $r"; sleep 0.3; done
