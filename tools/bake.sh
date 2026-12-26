#!/bin/sh
# Rebuild everything after editing plan.py. Usage: tools/bake.sh [samples]
set -e; cd "$(dirname "$0")/.."; mkdir -p work data
python3 tools/build.py; gcc -O3 -march=native -ffast-math -o work/bake tools/bake.c -lm -lpthread
./work/bake work/scene.txt work/light.bin ${1:-150}; python3 tools/encode.py
