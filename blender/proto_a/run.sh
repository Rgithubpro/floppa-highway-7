#!/bin/bash
# run.sh <id> [width]: build + review sheet
cd "$(dirname "$0")/../.."; B="C:/Program Files/Blender Foundation/Blender 5.3/blender.exe"
"$B" -b --factory-startup --python blender/proto_a/build.py -- $1 2>&1 | grep -vE "^$|Blender quit|Blender 5|INFO|Deprecat|use_nodes" | tail -${3:-25}
[ "$2" = 0 ] || "$B" -b --factory-startup --python blender/review.py -- shots/proto_a/$1.glb shots/proto_a/$1.png --wheels --w ${2:-960} 2>&1 | grep -E "REVIEW|Error|error"
