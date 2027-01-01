#!/bin/bash
# Rebuilds every model from its script, nine at a time, then compresses them. About three minutes.
cd "$(dirname "$0")/.."; D="${BLENDER_DIR:-C:/Program Files/Blender Foundation/Blender 5.3}"; PY="$D/5.3/python/bin/python.exe"; export OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1
run() { "$D/blender.exe" -b --factory-startup --python "$@" 2>&1 | grep -E "FAILED|WHERE|Error|^bad" | cut -c1-200; }
"$PY" -c "import sys; sys.path.insert(0, 'blender/cars'); import specs; print('\n'.join(specs.ALL))" | tr -d '\r' | xargs -P 9 -I{} "$PY" blender/cars/build.py {} public/models/cars
"$PY" blender/cars/traffic.py
run blender/heavy.py & run blender/cockpit.py -- build & run blender/wheels.py & wait; node tools/pack.mjs
