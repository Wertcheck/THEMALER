#!/usr/bin/env bash
# Builds all site images as AVIF + WebP from the owner's pictures (assets/source).
# Needs ffmpeg.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
root="$here/.."
out="$root/public/img"
src="$root/assets/source/bildcollage.png"
hero="$root/assets/source/hero.png"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$out"

encode() { # input name width
  ffmpeg -v error -y -i "$1" -vf "scale=$3:-2:flags=lanczos" -frames:v 1 -c:v libwebp -quality 80 "$out/$2-$3.webp"
  ffmpeg -v error -y -i "$1" -vf "scale=$3:-2:flags=lanczos,format=yuv420p" -frames:v 1 -c:v libaom-av1 -still-picture 1 -crf 30 -b:v 0 -cpu-used 4 "$out/$2-$3.avif"
}
crop() { # source name w:h:x:y widths...
  local source=$1 name=$2 box=$3; shift 3
  ffmpeg -v error -y -i "$source" -vf "crop=$box" -frames:v 1 "$work/$name.png"
  for width in "$@"; do encode "$work/$name.png" "$name" "$width"; done
}

crop "$hero" hero          1670:940:0:0      960 1670
crop "$hero" hero-mobile   1330:940:340:0    480 800 1200
# From the first hero picture; the crop leaves out the machine with a third-party logo.
crop "$root/assets/source/hero-1.png" ref-accent 752:940:920:0 480 752
crop "$root/assets/source/roller.png" roller 1670:940:0:0 800 1670
crop "$src" ref-facade    307:215:118:544   307
crop "$src" ref-light     253:177:40:764    253
crop "$src" ref-surface   253:177:1360:764  253
crop "$src" ref-detail    253:177:520:764   253

for name in before after; do
  crop "$root/assets/source/$name.png" "$name" 1670:940:0:0 480 960 1670
done
ffmpeg -v error -y -i "$hero" -vf "scale=1200:630:force_original_aspect_ratio=increase,crop=1200:630" -frames:v 1 -q:v 4 "$out/og.jpg"
