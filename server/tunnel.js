'use strict';
// Tunnel gratuit vers l'écouteur des participants : sous-processus `cloudflared` (« quick tunnel », sans compte), adresse publique temporaire.
// Le binaire n'est pas fourni avec Halo : il est cherché dans `outils/` (à côté de l'application), puis dans le PATH.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
// L'adresse annoncée, pas l'API de Cloudflare (« api.trycloudflare.com », citée dans les messages d'erreur quand le tunnel ne se crée pas).
const URL_RE = /https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/;

function findBinary() {
  if (process.env.HALO_CLOUDFLARED) return process.env.HALO_CLOUDFLARED;
  const local = path.join(ROOT, 'outils', process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared');
  return fs.existsSync(local) ? local : 'cloudflared';
}

const unavailable = why => new Error(`Tunnel indisponible : ${why}`);

// Lance le tunnel vers http://127.0.0.1:{port}. `bin` et `args` servent aux tests (faux binaire).
// `onExit` : appelé si le tunnel s'arrête après avoir donné son adresse (les tunnels rapides n'ont aucune garantie de durée).
function startTunnel({ port, bin, args, timeoutMs = 20000, onExit }) {
  return new Promise((resolve, reject) => {
    const cmd = bin || findBinary();
    const child = spawn(cmd, args || ['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${port}`], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let done = false, stopped = false, out = '';
    const stop = () => { stopped = true; try { child.kill(); } catch (e) { /* déjà arrêté */ } };
    const finish = (err, url) => {
      if (done) return;
      done = true; clearTimeout(timer);
      if (err) { stop(); reject(err); } else resolve({ url, stop });
    };
    const onData = d => {
      out = (out + d).slice(-4000);
      const m = URL_RE.exec(out);
      if (m) finish(null, m[0]);
    };
    child.stdout.on('data', onData); child.stderr.on('data', onData);
    child.on('error', e => finish(unavailable(e.code === 'ENOENT'
      ? 'cloudflared est introuvable. Placez-le dans le dossier « outils » de Halo (ou installez-le), ou partagez l’adresse du réseau local.'
      : e.message)));
    child.on('exit', code => { if (done) { if (onExit && !stopped) onExit(code); } else finish(unavailable(`le programme s’est arrêté (code ${code}).`)); });
    const timer = setTimeout(() => finish(unavailable('aucune adresse reçue à temps.')), timeoutMs);
  });
}

// Adresses de cette machine sur le réseau local, pour les participants situés sur le même réseau ou en VPN.
function lanUrls(port, code) {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) for (const a of list || []) {
    if (a.family === 'IPv4' && !a.internal) out.push(`http://${a.address}:${port}/p/${code}/`);
  }
  return out;
}

module.exports = { startTunnel, lanUrls };
