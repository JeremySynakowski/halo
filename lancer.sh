#!/usr/bin/env bash
# Lance Météo équipe avec Node.js (Linux, macOS ou WSL).
cd "$(dirname "$0")" || exit 1
exec node --use-system-ca server/main.js
