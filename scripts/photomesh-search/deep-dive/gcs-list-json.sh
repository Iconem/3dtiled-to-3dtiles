#!/bin/sh
# List top-level *.json objects (tileset roots) one and two levels down in a public, listable GCS bucket.
# Usage: gcs-list-json.sh <bucket> [prefix]   -> https URLs of .json keys
B=$1; P=$2
for pre in $(curl -s -m 30 "https://storage.googleapis.com/$B?prefix=$P&delimiter=/" | grep -oE "<Prefix>[^<]+" | sed 's/<Prefix>//'); do
  curl -s -m 30 "https://storage.googleapis.com/$B?prefix=$pre&delimiter=/" | grep -oE "<Key>[^<]+\.json</Key>" | sed -E "s#<Key>(.*)</Key>#https://storage.googleapis.com/$B/\1#"
  for sub in $(curl -s -m 30 "https://storage.googleapis.com/$B?prefix=$pre&delimiter=/" | grep -oE "<Prefix>[^<]+" | sed 's/<Prefix>//' | grep -v "^$pre$" | head -8); do
    curl -s -m 30 "https://storage.googleapis.com/$B?prefix=$sub&delimiter=/" | grep -oE "<Key>[^<]+\.json</Key>" | sed -E "s#<Key>(.*)</Key>#https://storage.googleapis.com/$B/\1#" | head -3
  done
done
