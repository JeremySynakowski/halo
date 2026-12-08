'use strict';
// Point d'entrée : démarre le serveur local (127.0.0.1 uniquement) et ouvre l'interface dans le navigateur.

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { Store, DataError } = require('./store');
const { App, APP_SIGNATURE } = require('./api');
const { Synchro } = require('./synchro');
const { Backups } = require('./sauvegarde');
const { protect, isWindows } = require('./secret');
const { closeAllLive } = require('./live');

const DEFAULT_PORT = 8787;
// Le dossier de données est placé à côté du dossier de l'application, pour pouvoir tout copier d'un bloc.
const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = process.env.METEO_DATA_DIR || path.join(ROOT, 'meteo-equipe-donnees');

fs.mkdirSync(DATA_DIR, { recursive: true });
const logFile = fs.createWriteStream(path.join(DATA_DIR, 'journal.log'), { flags: 'a' });
function log(...args) {
  const line = `${new Date().toISOString()} ${args.join(' ')}`;
  logFile.write(line + '\n');
  process.stdout.write(line + '\n');
}
console.info = (...args) => log(...args.map(String));
console.error = (...args) => log('ERREUR', ...args.map(a => (a instanceof Error ? a.stack : String(a))));

function openBrowser(url) {
  if (process.env.METEO_NO_BROWSER) return;
  let cmd, args;
  if (isWindows) { cmd = 'rundll32'; args = ['url.dll,FileProtocolHandler', url]; }
  else if (process.platform === 'darwin') { cmd = 'open'; args = [url]; }
  else {
    // Sous WSL, le navigateur par défaut de Windows est ouvert via l'explorateur.
    let wsl = false;
    try { wsl = /microsoft/i.test(fs.readFileSync('/proc/version', 'utf8')); } catch (e) { /* pas Linux */ }
    cmd = wsl ? 'explorer.exe' : 'xdg-open'; args = [url];
  }
  const p = spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true });
  p.on('error', e => log(`ouverture du navigateur impossible (${e.message}) : ouvrez ${url}`));
  p.unref();
}

async function runningInstance(instanceFile) {
  try {
    const { port } = JSON.parse(fs.readFileSync(instanceFile, 'utf8'));
    const url = `http://127.0.0.1:${port}/`;
    const r = await fetch(url + 'api/ping', { signal: AbortSignal.timeout(1000) });
    return (await r.text()).includes(APP_SIGNATURE) ? url : null;
  } catch (e) {
    return null;
  }
}

function listen(server, port) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => { server.removeListener('error', reject); resolve(server.address().port); });
  });
}

async function main() {
  const instanceFile = path.join(DATA_DIR, 'instance.json');
  const existing = await runningInstance(instanceFile);
  if (existing) {
    log(`instance déjà lancée sur ${existing} : ouverture d'un nouvel onglet`);
    openBrowser(existing);
    return setTimeout(() => process.exit(0), 500);
  }

  const dataFile = path.join(DATA_DIR, 'donnees.json');
  const backups = new Backups(DATA_DIR, dataFile, { log });
  let store;
  try {
    store = Store.load(dataFile, { beforeMigrate: text => { const n = backups.write(text, 'avant-migration'); log(`sauvegarde ${n} avant la mise à jour du format des données`); } });
    if (store.migrated) { store.save(); log(`format des données mis à jour (version ${store.d.schemaVersion})`); }
    for (const w of store.warnings) log('AVERTISSEMENT données :', w);
    if (store.readOnly) log(`AVERTISSEMENT les données viennent d'une version de Halo plus récente (format ${store.readOnly.version}) : lecture seule`);
  } catch (e) {
    if (!(e instanceof DataError)) throw e;
    // Fichier inutilisable : rien n'est écrasé, Halo démarre en mode récupération et l'interface propose les sauvegardes.
    log('ERREUR donnees.json inutilisable :', e.message);
    store = new Store(dataFile);
    store.recovery = { code: e.code, message: e.message };
  }
  const first = backups.atStart();
  if (first) log(`sauvegarde ${first}`);
  store.onBackup = () => { const n = backups.afterSave(); if (n) log(`sauvegarde ${n}`); };
  // Préparation des données, une fois qu'elles sont utilisables (au lancement, ou après une restauration en mode récupération).
  const prepare = () => {
    // Une séance ouverte aux participants ne survit pas à un redémarrage (plus d'écouteur ni de tunnel) : on la ferme, son état est gardé.
    if (closeAllLive(store)) store.save();
    // Sous Windows, les jetons simplement encodés (données venues de WSL) sont rechiffrés avec DPAPI.
    if (isWindows && !store.locked) {
      let changed = false;
      for (const c of store.d.clients) {
        if (c.tokenEnc && c.tokenEnc.startsWith('b64:')) {
          try { c.tokenEnc = protect(Buffer.from(c.tokenEnc.slice(4), 'base64').toString('utf8')); changed = true; } catch (e) { log('rechiffrement du jeton impossible :', e.message); }
        }
      }
      if (changed) store.save();
    }
  };

  let app;
  const synchro = new Synchro(store, DATA_DIR, ROOT, { log, onApplied: () => app && app.afterRemoteApplied() });
  const server = http.createServer((req, res) => app.handle(req, res));
  let port;
  try { port = await listen(server, DEFAULT_PORT); } catch (e) { port = await listen(server, 0); }
  const url = `http://127.0.0.1:${port}/`;
  const quit = () => {
    try { fs.unlinkSync(instanceFile); } catch (e) { /* déjà supprimé */ }
    log('arrêt demandé par le Scrum Master');
    try { app.live.close().catch(() => {}); } catch (e) { /* rien d'ouvert */ }
    try { synchro.flush(); } catch (e) { log('dernière synchronisation entre postes impossible :', e.message); }
    logFile.end(() => process.exit(0));
  };
  app = new App(store, port, quit, synchro, backups);
  // La synchronisation entre postes et l'actualisation Jira ne démarrent que sur des données utilisables.
  let started = false;
  app.afterRecovery = () => { if (started || store.locked) return; started = true; prepare(); synchro.start(); app.startAutoSync(); };
  fs.writeFileSync(instanceFile, JSON.stringify({ port, pid: process.pid }), { mode: 0o600 });
  app.afterRecovery();
  log(`Halo démarré sur ${url} (données : ${DATA_DIR})`);
  console.log('\nGardez cette fenêtre ouverte (elle peut rester réduite) : la fermer arrête Halo.\n');
  setTimeout(() => openBrowser(url), 300);
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, quit);
}

main().catch(e => { log('ERREUR FATALE', e.stack || e.message); process.exit(1); });
