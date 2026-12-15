#!/usr/bin/env bash
# Regenerates the plain-shape test fixtures (no character art). Needs ImageMagick 7.
set -euo pipefail
cd "$(dirname "$0")"

# 3 frames, white background, red disc with a white "eye" inside; delays 100/300/100 ms
magick -size 60x60 \
  \( xc:white -fill red -draw 'circle 25,30 25,12' -fill white -draw 'circle 25,30 25,26' -set delay 10 \) \
  \( xc:white -fill red -draw 'circle 30,30 30,12' -fill white -draw 'circle 30,30 30,26' -set delay 30 \) \
  \( xc:white -fill red -draw 'circle 35,30 35,12' -fill white -draw 'circle 35,30 35,26' -set delay 10 \) \
  -loop 0 white-bg.gif

# 2 frames, already transparent, blue square moving; disposal 2 (restore to background)
magick -size 40x40 -dispose Background \
  \( xc:none -fill blue -draw 'rectangle 5,5 20,20' -set delay 20 \) \
  \( xc:none -fill blue -draw 'rectangle 18,18 33,33' -set delay 20 \) \
  -loop 0 transparent.gif

# 75 frames, transparent, a dot moving; 40 ms each (like Giphy stickers)
args=()
for i in $(seq 0 74); do
  args+=( \( xc:none -fill green -draw "circle $((10 + i % 30)),24 $((10 + i % 30)),18" -set delay 4 \) )
done
magick -size 48x48 -dispose Background "${args[@]}" -loop 0 many.gif

# optimized GIF: later frames are partial patches that rely on the previous frame (disposal none)
magick -size 50x50 -dispose None \
  \( xc:yellow -fill black -draw 'rectangle 0,0 9,9' -set delay 10 \) \
  \( xc:yellow -fill black -draw 'rectangle 0,0 9,9' -fill black -draw 'rectangle 40,40 49,49' -set delay 10 \) \
  -layers Optimize -loop 0 optimized.gif

# a still PNG and a non-image file
magick -size 30x20 xc:white -fill purple -draw 'rectangle 5,5 24,14' still.png
printf 'this is not an image\n' > not-image.txt
