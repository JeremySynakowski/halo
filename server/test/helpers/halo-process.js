'use strict';
// Lance un vrai serveur Halo (server/main.js) dans un dossier de données temporaire, comme le fait « Lancer Halo.bat ».

const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const MAIN = path.resolve(__dirname, '..', '..', 'main.js');

async function startHalo({ dataDir } = {}) {
  const dir = dataDir || fs.mkdtempSync(path.join(os.tmpdir(), 'halo-e2e-'));
  const child = spawn(process.execPath, [MAIN], { env: { ...process.env, METEO_DATA_DIR: dir, METEO_NO_BROWSER: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  child.stdout.on('data', d => { out += d; });
  child.stderr.on('data', d => { out += d; });
  const instance = path.join(dir, 'instance.json');
  const deadline = Date.now() + 15000;
  let url = null;
  while (Date.now() < deadline && !url) {
    await new Promise(r => setTimeout(r, 100));
    if (child.exitCode !== null) throw new Error('Halo s\'est arrêté au lancement :\n' + out);
    try {
      const { port } = JSON.parse(fs.readFileSync(instance, 'utf8'));
      if ((await (await fetch(`http://127.0.0.1:${port}/api/ping`)).text()).includes('meteo-equipe')) url = `http://127.0.0.1:${port}`;
    } catch (e) { /* pas encore prêt */ }
  }
  if (!url) { child.kill(); throw new Error('Halo n\'a pas démarré à temps :\n' + out); }
  const stop = () => new Promise(resolve => { if (child.exitCode !== null) return resolve(); child.once('exit', resolve); child.kill(); });
  return { url, dir, stop, output: () => out };
}

// Client d'API minimal : JSON dans les deux sens, erreur claire sur un statut ≥ 400.
function client(url) {
  return async (method, p, body) => {
    const r = await fetch(url + '/api' + p, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await r.text();
    let json = null; try { json = JSON.parse(text); } catch (e) { /* texte brut */ }
    if (!r.ok) throw new Error(`${method} ${p} → ${r.status} ${(json && json.error) || text}`);
    return json !== null ? json : text;
  };
}

module.exports = { startHalo, client };
