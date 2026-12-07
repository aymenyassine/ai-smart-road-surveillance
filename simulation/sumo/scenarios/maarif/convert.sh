#!/usr/bin/env bash
set -euo pipefail

if (( $# > 1 )); then
    printf 'Usage: bash %s [extrait.osm.xml]\n' "$0" >&2
    exit 2
fi

scenario_dir=$(cd -- "$(dirname -- "$0")" && pwd)
osm_file=maarif.osm.xml.gz
if (( $# == 1 )); then
    osm_file=$(realpath -- "$1")
fi

cd -- "$scenario_dir"
netconvert --osm-files "$osm_file" \
    --keep-edges.by-vclass passenger \
    --output.street-names \
    --geometry.remove \
    --output-file maarif.net.xml
