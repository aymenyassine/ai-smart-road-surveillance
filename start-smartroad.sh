#!/usr/bin/env bash
set -euo pipefail

cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
compose_files=(-f docker-compose.yml)

if command -v nvidia-smi >/dev/null 2>&1 &&
   nvidia-smi -L >/dev/null 2>&1; then
    if docker run --rm --network none --gpus all python:3.12-slim nvidia-smi -L >/dev/null 2>&1; then
        compose_files+=(-f docker-compose.gpu.yml)
        printf '%s\n' 'SmartRoad : GPU NVIDIA accessible dans Docker.'
    else
        printf '%s\n' 'SmartRoad : GPU NVIDIA inaccessible dans Docker, démarrage sur CPU.' >&2
    fi
else
    printf '%s\n' 'SmartRoad : GPU NVIDIA indisponible, démarrage sur CPU.'
fi

exec docker compose "${compose_files[@]}" up -d --build "$@"
