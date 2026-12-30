#!/bin/sh
# Several screenshots at once on one sheet:  sh tools/look.sh out.jpg [shot options] -- name="query" ["js to run first"] ...
out=$1; shift; opts=""; while [ "$1" != "--" ]; do opts="$opts $1"; shift; done; shift; files=""
while [ $# -gt 0 ]; do n=${1%%=*}; case "${2:-}" in js:*) node tools/shot.mjs --port=${PORT:-4000} $opts --eval="(async()=>{${2#js:}})()" "$1" 2>&1 | grep -iE "error|problem" & files="$files shots/$n.png"; shift 2;; *) node tools/shot.mjs --port=${PORT:-4000} $opts "$1" 2>&1 | grep -iE "error|problem" & files="$files shots/$n.png"; shift;; esac; done; wait
"${PYTHON:-python}" tools/sheet.py "shots/$out" $files
