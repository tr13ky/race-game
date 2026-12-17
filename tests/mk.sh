#!/bin/bash
# usage: mk.sh <repo-dir> <dest-dir>  -> test copy with index.html as race-prototype.html
S=$1; D=$2; rm -rf "$D"; mkdir -p "$D"
cp "$S"/engine.js "$S"/ai.js "$S"/net.js "$S"/rl.js "$D"/; cp -r "$S"/data "$D"/data
[ -d "$S/rl" ] && cp -r "$S"/rl "$D"/rl
cp "$S"/index.html "$D"/race-prototype.html
ln -s "$S"/cards "$D"/cards; ln -s "$S"/icons "$D"/icons
echo "$D"
