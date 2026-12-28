#!/bin/sh
# Joins the films that main.mjs left in $FILMS into docs/media/tour.mp4, with a title before each.
set -e
films=${FILMS:?Set FILMS to the folder with the films}; media=${MEDIA:-$(dirname "$0")/../media}; tmp=$(mktemp -d); n=0
add() {
  n=$((n + 1)); f=$(printf '%s/%02d' "$tmp" $n)
  printf '%s' "$2" > "$f.txt"
  ffmpeg -y -loglevel error -f lavfi -i "color=c=0x17203a:s=1200x750:r=20:d=1.6" -vf "drawtext=textfile=$f.txt:fontcolor=white:fontsize=46:x=(w-tw)/2:y=(h-th)/2" -c:v libx264 -pix_fmt yuv420p -crf 24 "$f-a.mp4"
  ffmpeg -y -loglevel error -i "$films/$1.mkv" -vf "scale=1200:750" -r 20 -c:v libx264 -pix_fmt yuv420p -crf 24 "$f-b.mp4"
  printf "file '%s'\nfile '%s'\n" "$f-a.mp4" "$f-b.mp4" >> "$tmp/list"
}
add draw 'Draw'; add links 'Link notes'; add ink-link 'Link handwriting'; add map 'See how it hangs together'; add search 'Find it again'
add now 'One thing at a time'; add beside 'Two notes at once'; add mindmap 'Mind maps'; add machine 'State machines'; add grammar 'Grammar while you write'; add dictate 'Speak instead of typing'
ffmpeg -y -loglevel error -f concat -safe 0 -i "$tmp/list" -c copy -movflags +faststart "$media/tour.mp4"
rm -r "$tmp"
