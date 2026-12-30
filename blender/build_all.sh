#!/bin/bash
# Rebuilds every model from its script, side by side, then compresses them. About 40 seconds.
cd "$(dirname "$0")/.."; B="${BLENDER:-C:/Program Files/Blender Foundation/Blender 5.3/blender.exe}"; run() { "$B" -b --factory-startup --python "$@" 2>&1 | grep -E "FAILED|WHERE|Error|^bad" | cut -c1-200; }
for g in miraz,emberline,brawler,noirette,kite boreal,nordhaus,rifter,regent,piko mochi,strato,aureon,stellar,zenith blanc,obsidian,raijin,venomtail,suzaku heide,arroyo,hibana,volta wren,tsubame,kazan,fornace,cuneo,soprano kohle,zefiro,fjellrav,peregrin,hako; do run blender/proto_a/family.py -- $g & done
(run blender/traffic.py; run blender/traffic_more.py -- shots/w/traffic.png) & run blender/cockpit.py -- build & run blender/wheels.py & wait; node tools/pack.mjs
