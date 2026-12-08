#!/usr/bin/env bash
# Construit le paquet Windows prêt à l'emploi : dist/Halo/ et dist/Halo.zip.
# Il contient node.exe officiel (signé par l'OpenJS Foundation, accepté par Smart App Control),
# l'application et le lanceur « Lancer Halo.bat ». Aucune installation ni signature nécessaire.
set -euo pipefail
cd "$(dirname "$0")/.."
# Version de Node livrée : une seule source, scripts/node-version.txt (une montée de version = une ligne à changer).
NODE_VERSION="${NODE_VERSION:-$(tr -d '[:space:]' < scripts/node-version.txt)}"
OUT=dist/Halo
CACHE=dist/.cache
mkdir -p "$CACHE"

ZIP="$CACHE/node-v$NODE_VERSION-win-x64.zip"
if [ ! -f "$ZIP" ]; then
  echo "Téléchargement de Node.js $NODE_VERSION pour Windows…"
  curl -fsSL -o "$ZIP" "https://nodejs.org/dist/v$NODE_VERSION/node-v$NODE_VERSION-win-x64.zip"
  # Vérification de l'empreinte publiée par nodejs.org.
  WANT=$(curl -fsSL "https://nodejs.org/dist/v$NODE_VERSION/SHASUMS256.txt" | awk -v f="node-v$NODE_VERSION-win-x64.zip" '$2 == f {print $1}')
  GOT=$(sha256sum "$ZIP" | awk '{print $1}')
  [ -n "$WANT" ] && [ "$WANT" = "$GOT" ] || { rm -f "$ZIP"; echo "Empreinte SHA-256 invalide pour $ZIP" >&2; exit 1; }
fi

# On conserve un éventuel dossier de données présent dans le paquet.
mkdir -p "$OUT"
# node.exe n'est remplacé que s'il a changé : il peut être verrouillé par une instance en cours d'exécution.
find "$OUT" -mindepth 1 -maxdepth 1 ! -name meteo-equipe-donnees ! -name node -exec rm -rf {} +
mkdir -p "$OUT/node"
python3 - "$ZIP" "$OUT/node/node.exe" "$NODE_VERSION" <<'PY'
import os, sys, zipfile
zf, dest, ver = sys.argv[1], sys.argv[2], sys.argv[3]
with zipfile.ZipFile(zf) as z:
    data = z.read(f'node-v{ver}-win-x64/node.exe')
if not (os.path.exists(dest) and open(dest, 'rb').read() == data):
    with open(dest, 'wb') as f:
        f.write(data)
PY
cp -r server web "$OUT/"
rm -rf "$OUT/server/test"
cp "Lancer Halo.bat" "$OUT/"
cp docs/LISEZMOI.txt "$OUT/LISEZMOI.txt"

rm -f dist/Halo.zip
python3 - <<'PY'
import os, zipfile
root = 'dist/Halo'
with zipfile.ZipFile('dist/Halo.zip', 'w', zipfile.ZIP_DEFLATED) as z:
    for d, _, files in os.walk(root):
        if 'meteo-equipe-donnees' in d.split(os.sep):
            continue
        for f in files:
            p = os.path.join(d, f)
            z.write(p, os.path.join('Halo', os.path.relpath(p, root)))
PY
echo "Paquet prêt : $OUT/ et dist/Halo.zip ($(du -h dist/Halo.zip | cut -f1))"
