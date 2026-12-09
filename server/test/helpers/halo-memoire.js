'use strict';
// Halo dans le processus du test : vraie App (routes, règles, stockage) sur un dossier temporaire, mais l'accès Jira est
// un double en mémoire (helpers/double-jira.js). Aucun processus enfant, aucune connexion vers Jira : rapide et déterministe.
// L'API est appelée par `app.handle` sur un serveur HTTP local, avec le client d'API de halo-process.js.

const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { App } = require('../../api');
const { Store } = require('../../store');
const { Synchro } = require('../../synchro');
const { Backups } = require('../../sauvegarde');
const { client } = require('./halo-process');

async function startHaloMemoire(jira) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'halo-mem-'));
  const file = path.join(dir, 'donnees.json');
  const store = Store.load(file);
  const backups = new Backups(dir, file, { log: () => {} });
  const synchro = new Synchro(store, dir, path.resolve(__dirname, '..', '..', '..'), { log: () => {} });   // jamais démarré : pas de minuterie
  const app = new App(store, 0, () => {}, synchro, backups, { jira: jira.factory });
  const server = http.createServer((req, res) => app.handle(req, res));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  app.port = server.address().port;   // la garde « hôte local » de l'App compare l'en-tête Host à ce port
  const url = `http://127.0.0.1:${app.port}`;
  const stop = async () => { server.close(); await app.live.close().catch(() => {}); fs.rmSync(dir, { recursive: true, force: true }); };
  return { app, url, dir, api: client(url), stop };
}

module.exports = { startHaloMemoire };
