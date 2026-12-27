#!/bin/sh
set -e
HERE=$(cd "$(dirname "$0")" && pwd)
LIB=/Users/lilai/lemo-opuscar
export LIB
[ -f "$LIB/core/render/video.mjs" ] || { echo "set LIB to the library folder"; exit 1; }
cd "$LIB"

node core/render/events.mjs "$HERE"
node core/render/readcheck.mjs "$HERE"
"$LIB/.venv/bin/python" "$HERE/mix.py"
node core/render/video.mjs "$HERE" --fps 24 --workers 4 --out "$HERE/out/video.mp4"
sh core/render/mux.sh "$HERE/out/video.mp4" "$HERE/out/mix.wav" "$HERE/snapclone-promo.mp4" 24 0
