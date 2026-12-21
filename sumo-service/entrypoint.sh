#!/bin/bash
set -euo pipefail

SCENARIO_DIR="${SUMO_CONFIG:-/scenario/maarif.sumocfg}"
SCENARIO_DIR=$(dirname "$SCENARIO_DIR")
NET_FILE="$SCENARIO_DIR/maarif.net.xml"
OSM_FILE="$SCENARIO_DIR/maarif.osm.xml.gz"

# Si le net.xml existe, vérifier s'il contient des classes inconnues
# et le régénérer si nécessaire depuis le .osm.xml.gz
if [ -f "$NET_FILE" ]; then
    if grep -qE 'allow="[^"]*\b(subway|cable_car|aircraft|wheelchair|scooter|drone|container)\b' "$NET_FILE" 2>/dev/null; then
        echo "[entrypoint] net.xml contient des classes inconnues — régénération en cours..."
        if [ -f "$OSM_FILE" ]; then
            netconvert \
                --osm-files "$OSM_FILE" \
                --keep-edges.by-vclass passenger,delivery \
                --remove-edges.by-vclass tram,rail,subway,bus,bicycle,pedestrian,cable_car,aircraft,wheelchair,scooter,drone,container \
                --output.street-names \
                --geometry.remove \
                --output-file "$NET_FILE" \
                2>&1 | grep -v "^$" || true
            echo "[entrypoint] net.xml régénéré avec succès"
        else
            echo "[entrypoint] AVERTISSEMENT: .osm.xml.gz introuvable, impossible de régénérer"
        fi
    else
        echo "[entrypoint] net.xml OK — pas de classes inconnues"
    fi
fi

exec python3 /app/service.py
