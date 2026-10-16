#!/usr/bin/env bash
# Compile les exécutables dans dist/ (Go 1.24 ou plus récent requis).
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p dist
GOOS=windows GOARCH=amd64 go build -trimpath -ldflags "-s -w -H windowsgui" -o dist/MeteoEquipe.exe .
GOOS=linux GOARCH=amd64 go build -trimpath -ldflags "-s -w" -o dist/meteo-equipe .
echo "Exécutables générés dans dist/"
