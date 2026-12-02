#!/bin/sh
set -eu

if [ ! -f website/.env ]; then
    echo "Missing website/.env. Copy website/.env.example and configure it first." >&2
    exit 1
fi

docker compose --env-file website/.env up -d --build
docker compose --env-file website/.env ps