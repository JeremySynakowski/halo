'use strict';
// Écouteur HTTP réservé aux participants d'une séance ouverte. Distinct du serveur du Scrum Master (127.0.0.1) : c'est lui qu'expose le tunnel.
// Liste blanche stricte : tout ce qui n'est pas une route ci-dessous, ou qui n'a pas le bon code, reçoit le même 404.
//   /p/{code}/                      page participant            /p/{code}/static/{fichier}   ses trois fichiers
//   /p/{code}/api/{meta|join|state|checkin|roti|notes|notes/{id}|vote}   (séance de rétro)
//   /p/{code}/api/{meta|join|state|daily}                              (météo du matin)

const crypto = require('node:crypto');
const net = require('node:net');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const V = require('./live');
const A = require('./live-actions');
const { InvalidInput } = require('./suivi');

const MAX_BODY = 16 * 1024;
const RATE_MAX = 30, RATE_MS = 10000;
// Délais et plafond de connexions de l'écouteur (réglables pour les tests). Une connexion lente ou inactive est coupée ; au-delà du plafond, node refuse les nouvelles connexions sans toucher aux existantes.
const DEFAULT_LIMITS = { headersTimeout: 10000, requestTimeout: 15000, inactivityMs: 30000, maxConnections: 200, checkIntervalMs: 2000 };
const RATE_ANON_MAX = 60;      // requêtes sans identité valide (page, meta, join), par client ; le compteur est propre à chaque client (adresse d'origine), pas partagé
const RATE_OVERFLOW_MAX = 300; // compteur commun aux clients qui arrivent quand la table est pleine
const MAX_KEYS = 1000;         // taille maximale de la table des compteurs
const JS = 'text/javascript; charset=utf-8', CSS = 'text/css; charset=utf-8';
// Fichiers servis, par nom : les trois de web/participant/, puis le socle partagé avec l'interface du Scrum Master (web/partage/ : esc, post-it).
const FILES = { 'index.html': 'text/html; charset=utf-8', 'participant.js': JS, 'participant.css': CSS };
const SHARED_FILES = { 'texte.js': JS, 'postit.js': JS, 'postit.css': CSS };
// En-têtes de sécurité de toutes les réponses. Le code de la séance est dans l'URL : pas de Referer. Les `style` en ligne servent à la couleur des post-its.
const SECURITY = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
};
const sha = v => crypto.createHash('sha256').update(String(v)).digest();

class ParticipantServer {
  // resolve() : { kind: 'retro'|'daily', s, team, code } de la séance ouverte, ou null. save() : enregistre les données après une écriture.
  // host : interface d'écoute. Boucle locale par défaut (le tunnel s'y connecte) ; '0.0.0.0' seulement pour partager l'adresse du réseau local.
  constructor({ resolve, save, webDir, sharedDir = path.join(webDir, '..', 'partage'), host = '127.0.0.1', limits = {} }) {
    this.resolve = resolve; this.save = save; this.webDir = webDir; this.sharedDir = sharedDir; this.host = host;
    this.hits = new Map();
    const L = { ...DEFAULT_LIMITS, ...limits };
    this.server = http.createServer({ connectionsCheckingInterval: L.checkIntervalMs }, (req, res) => this.handle(req, res).catch(e => { console.error(e); this.send(res, 500, { error: 'Erreur interne.' }); }));
    this.server.headersTimeout = L.headersTimeout; this.server.requestTimeout = L.requestTimeout;
    this.server.timeout = L.inactivityMs;   // sans activité sur la connexion : coupée (aucun écouteur « timeout » : node la détruit)
    this.server.keepAliveTimeout = Math.min(5000, L.inactivityMs);
    this.server.maxConnections = L.maxConnections;
  }

  start() {
    return new Promise((ok, fail) => {
      this.server.once('error', fail);
      this.server.listen(0, this.host, () => { this.server.removeListener('error', fail); ok(this.server.address().port); });
    });
  }

  stop() {
    return new Promise(ok => { this.server.close(() => ok()); this.server.closeAllConnections && this.server.closeAllConnections(); });
  }

  send(res, status, v, type = 'application/json; charset=utf-8') {
    res.writeHead(status, { ...SECURITY, 'Content-Type': type });
    res.end(typeof v === 'string' ? v : JSON.stringify(v));
  }
  notFound(res) { this.send(res, 404, 'introuvable', 'text/plain; charset=utf-8'); }

  // Identité de limitation d'un client sans jeton valide : son adresse d'origine. Derrière le tunnel, toutes les connexions viennent de la boucle locale
  // et l'adresse réelle est dans `Cf-Connecting-Ip` (posé par le tunnel) : on ne la lit que pour une connexion venue de la boucle locale, jamais d'un client direct.
  // Sans en-tête valable, repli sur l'adresse de la connexion (un seul compteur pour tout le tunnel : moins équitable, mais sûr).
  clientKey(req) {
    const addr = String((req.socket && req.socket.remoteAddress) || '').replace(/^::ffff:/, '');
    const loopback = addr === '127.0.0.1' || addr === '::1';
    const fwd = loopback ? String(req.headers['cf-connecting-ip'] || '').trim() : '';
    return 'a:' + (net.isIP(fwd) ? fwd : addr);
  }

  // Un compteur par participant valide et un par client anonyme (adresse d'origine). La table est bornée : quand elle est pleine, les nouveaux clients
  // partagent un compteur « débordement », donc la mémoire ne croît pas sur une longue séance.
  limited(key, max) {
    const now = Date.now();
    if (this.hits.size >= MAX_KEYS / 2) for (const [k, v] of this.hits) if (!v.some(t => now - t < RATE_MS)) this.hits.delete(k);
    if (!this.hits.has(key) && this.hits.size >= MAX_KEYS) { key = 'overflow'; max = RATE_OVERFLOW_MAX; }
    const list = (this.hits.get(key) || []).filter(t => now - t < RATE_MS);
    list.push(now); this.hits.set(key, list);
    return list.length > max;
  }

  readBody(req) {
    return new Promise(ok => {
      const parts = []; let size = 0, over = false;
      req.on('data', c => { size += c.length; if (size > MAX_BODY) over = true; else parts.push(c); });
      req.on('end', () => {
        if (over) return ok({ tooBig: true });
        try { ok({ body: parts.length ? JSON.parse(Buffer.concat(parts).toString('utf8')) : {} }); } catch (e) { ok({ invalid: true }); }
      });
      req.on('error', () => ok({ invalid: true }));
    });
  }

  async handle(req, res) {
    const m = /^\/p\/([^/]*)\/(.*)$/.exec((req.url || '').split('?')[0]);
    const cur = m && this.resolve();
    if (!m || !cur || !m[1] || !crypto.timingSafeEqual(sha(m[1]), sha(cur.code))) return this.notFound(res);
    const rel = m[2], method = req.method;
    if (method === 'GET' && (rel === '' || rel.startsWith('static/'))) {
      const name = rel === '' ? 'index.html' : rel.slice(7);
      const own = Object.prototype.hasOwnProperty.call(FILES, name), shared = !own && Object.prototype.hasOwnProperty.call(SHARED_FILES, name);
      if (!own && !shared) return this.notFound(res);
      let data; try { data = fs.readFileSync(path.join(own ? this.webDir : this.sharedDir, name)); } catch (e) { return this.notFound(res); }
      res.writeHead(200, { ...SECURITY, 'Content-Type': own ? FILES[name] : SHARED_FILES[name] });
      return res.end(data);
    }
    const nid = /^api\/notes\/([^/]+)$/.exec(rel);
    const key = `${method} ${nid ? 'api/notes/:id' : rel}`;
    // Liste blanche selon le type de séance : la météo du matin n'a aucune des routes de la rétro, et inversement.
    const COMMON = ['GET api/meta', 'POST api/join', 'GET api/state'];
    const ROUTES = cur.kind === 'daily' ? [...COMMON, 'POST api/daily']
      : [...COMMON, 'POST api/checkin', 'POST api/roti', 'POST api/notes', 'PUT api/notes/:id', 'DELETE api/notes/:id', 'POST api/vote'];
    if (!ROUTES.includes(key)) return this.notFound(res);

    const token = String(req.headers['x-participant'] || '');
    const known = V.isParticipant(V.ensureLive(cur.s), token);
    if (known ? this.limited('p:' + token, RATE_MAX) : this.limited(this.clientKey(req), RATE_ANON_MAX)) return this.send(res, 429, { error: 'Trop de requêtes, patientez un instant.' });
    const { s, team } = cur;
    let body = {};
    if (method !== 'GET' && method !== 'DELETE') {
      const r = await this.readBody(req);
      if (r.tooBig) return this.send(res, 413, { error: 'Message trop long.' });
      if (r.invalid) return this.send(res, 400, { error: 'Message illisible.' });
      body = r.body && typeof r.body === 'object' ? r.body : {};
    } else req.resume();
    try {
      let out;
      if (key === 'GET api/meta') out = { kind: cur.kind, session: { name: cur.kind === 'daily' ? 'Météo du matin' : s.name }, members: (team.members || []).filter(x => x.active !== false).map(x => x.name) };
      else if (key === 'POST api/join') out = V.joinParticipant(s, team, body);
      else {
        if (!known) return this.send(res, 401, { error: 'Participant inconnu : rejoignez la séance.' });
        V.touch(s, token);
        if (key === 'GET api/state') out = cur.kind === 'daily' ? A.dailyView(s, team, token) : A.participantView(s, team, token);
        else if (key === 'POST api/daily') { A.participantDaily(s, team, token, body); out = { ok: true }; }
        else if (key === 'POST api/checkin') { A.participantCheckin(s, team, token, String(body.weather || '')); out = { ok: true }; }
        else if (key === 'POST api/roti') { A.participantRoti(s, team, token, Number(body.score)); out = { ok: true }; }
        else if (key === 'POST api/notes') out = A.participantAddNote(s, token, body);
        else if (key === 'PUT api/notes/:id') out = A.participantEditNote(s, token, nid[1], body);
        else if (key === 'DELETE api/notes/:id') { A.participantRemoveNote(s, token, nid[1]); out = { ok: true }; }
        else out = A.participantVote(s, token, String(body.noteId || ''), Number(body.delta));
      }
      if (method !== 'GET') this.save();
      this.send(res, 200, out);
    } catch (e) {
      if (e instanceof V.LiveError) return this.send(res, e.status, { error: e.message, ...(e.similar ? { similar: e.similar } : {}) });
      if (e instanceof InvalidInput) return this.send(res, 400, { error: e.message });
      throw e;
    }
  }
}

module.exports = { ParticipantServer, SECURITY };
