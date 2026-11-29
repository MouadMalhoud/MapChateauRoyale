#!/usr/bin/env bash
# Convertit les photos HEIC de Assets/ en JPEG léger (2400 px max) dans converted/.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p converted

for file in Assets/*.[Hh][Ee][Ii][Cc]; do
  name="$(basename "${file%.*}")"
  sips -s format jpeg -s formatOptions 70 -Z 2400 "$file" --out "converted/$name.jpg" >/dev/null
done

echo "$(ls converted | wc -l | tr -d ' ') photos converties :" && du -sh converted
