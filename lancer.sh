#!/usr/bin/env bash
# Lance Météo équipe (version Linux, dans WSL) : utilisable tant que l'exe Windows n'est pas signé.
cd "$(dirname "$0")" || exit 1
if [ ! -x dist/meteo-equipe ]; then
  echo "Exécutable introuvable : lancez d'abord ./build.sh"
  read -r -p "Appuyez sur Entrée pour fermer…"
  exit 1
fi
exec ./dist/meteo-equipe
