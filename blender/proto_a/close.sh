#!/bin/bash
# close.sh <id> <out> cams... : close-up sheet
cd "$(dirname "$0")/../.."; i=$1; o=$2; shift 2
"C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --factory-startup --python blender/proto_a/shot.py -- shots/proto_a/$i.glb shots/proto_a/$o.png "$@" 2>&1 | grep -E "Error|error|File" 
