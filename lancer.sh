#!/usr/bin/env bash
# Lance Halo avec Node.js (Linux, macOS ou WSL).
cd "$(dirname "$0")" || exit 1
command -v node >/dev/null 2>&1 || { echo "Node.js est introuvable : installez Node.js 22.15 ou plus récent." >&2; exit 1; }
exec node --use-system-ca server/main.js
