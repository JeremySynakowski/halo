'use strict';
// API HTTP de l'outil : authentification du Scrum Master, profils client, équipes, sujets, météo, photo du jour.

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { JiraClient } = require('./jira');
const { unprotect } = require('./secret');
const { team, DataError } = require('./store');
const L = require('./logic');
const SUI = require('./suivi');
const SIG = require('./signaux');
const V = require('./live');
const { LiveControl } = require('./live-control');
const KB = require('./kanban');
const { SyncError } = require('./synchro');
const { BackupError } = require('./sauvegarde');

// Routeurs par domaine, dans l'ordre d'enregistrement (la première route qui correspond gagne : voir docs/structure-api.md).
const ROUTERS = [require('./routes/tendances'), require('./routes/sauvegardes'), require('./routes/configuration'), require('./routes/suivi'), require('./routes/retro'), require('./routes/echange')];

const { HttpError, bad, notFound, trim, hashPassword, jiraName } = require('./api-commun');
const APP_SIGNATURE = 'meteo-equipe';
const SESSION_COOKIE = 'meteo_session';
const SESSION_IDLE_MS = 8 * 3600 * 1000;
const MAX_FAILS = 5;
const LOCK_MS = 15 * 60 * 1000;
const WEB_DIR = path.join(__dirname, '..', 'web');
// Politique de contenu de l'interface : aucun script hors des fichiers de web/ (ni balise <script> en ligne, ni gestionnaire onclick=…),
// donc une injection HTML qui échapperait à l'échappement ne pourrait pas s'exécuter. Les `style` en ligne servent aux couleurs.
// img-src data: blob: : images importées dans les supports et exports PDF/PNG (canvas). Aucune ressource externe.
const CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'";
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json' };

// Routes ouvertes quand les données sont verrouillées : en récupération (fichier inutilisable) seulement l'état et les
// sauvegardes ; en lecture seule (données d'une version plus récente), tout ce qui lit, plus connexion et sauvegardes.
const RECOVERY_OK = new Set(['/api/ping', '/api/status', '/api/sauvegardes', '/api/sauvegardes/restore']);
const READONLY_OK = new Set(['/api/login', '/api/logout', '/api/sauvegardes', '/api/sauvegardes/restore']);

class App {
  // synchro : service de synchronisation entre postes (voir synchro.js)
  // options.jira : fabrique `(url, email, jeton) => accès Jira` ; les tests y mettent un double en mémoire (voir server/jira/client.js).
  constructor(store, port, quit, synchro, backups, options = {}) {
    this.st = store;
    this.jiraFactory = options.jira || ((url, email, token) => new JiraClient(url, email, token));
    this.synchro = synchro;
    this.backups = backups;
    this.needJiraRefresh = false;   // des données viennent d'un autre poste : relire Jira sans attendre la prochaine échéance
    this.port = port;
    this.quit = quit;
    this.sessions = new Map();
    this.fails = 0;
    this.lockUntil = 0;
    this.tokens = new Map(); // jetons déchiffrés en mémoire, par client (évite un appel DPAPI à chaque synchronisation)
    this.routes = [];
    this.live = new LiveControl({ store, webDir: path.join(WEB_DIR, 'participant'), sharedDir: path.join(WEB_DIR, 'partage'), save: () => this.save() });
    this.setupRoutes();
  }

  // ---------- routage ----------

  route(method, pattern, handler, auth = true) {
    const keys = [];
    const re = new RegExp('^' + pattern.replace(/\{(\w+)\}/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
    this.routes.push({ method, re, keys, handler, auth });
  }

  setupRoutes() {
    const r = (m, p, h, auth) => this.route(m, p, h.bind(this), auth);
    r('GET', '/api/ping', () => ({ raw: APP_SIGNATURE }), false);
    // Routeurs par domaine (server/routes/) : même forme `[méthode, motif, gestionnaire, auth]`, gestionnaire appelé avec this = l'App.
    for (const router of ROUTERS) for (const [m, p, h, auth] of router.routes) r(m, p, h, auth);
  }

  async handle(req, res) {
    // Refuse toute requête qui ne vise pas l'adresse locale (protection contre le DNS rebinding).
    const host = req.headers.host || '';
    if (host !== `127.0.0.1:${this.port}` && host !== `localhost:${this.port}`) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('hôte refusé');
    }
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Content-Security-Policy', CSP);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    const url = new URL(req.url, `http://${host}`);
    if (!url.pathname.startsWith('/api/')) return this.serveStatic(url.pathname, res);

    const rt = this.routes.find(x => x.method === req.method && x.re.test(url.pathname));
    if (!rt) return this.json(res, 404, { error: 'Route inconnue.' });
    const m = rt.re.exec(url.pathname);
    const params = Object.fromEntries(rt.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
    try {
      if (this.st.recovery && !RECOVERY_OK.has(url.pathname)) throw new HttpError(503, 'Le fichier de données est inutilisable : restaurez une sauvegarde pour reprendre (mode récupération).');
      if (this.st.readOnly && req.method !== 'GET' && !READONLY_OK.has(url.pathname)) throw new HttpError(409, `Vos données viennent d'une version de Halo plus récente (format ${this.st.readOnly.version}, cette version lit jusqu'au ${this.st.readOnly.supported}) : Halo est en lecture seule. Installez la dernière version de Halo.`);
      if (rt.auth && this.authRequired() && !this.validSession(req)) throw new HttpError(401, 'Session expirée : reconnectez-vous.');
      let body = {};
      if (req.method === 'POST' || req.method === 'PUT') {
        body = (req.headers['content-type'] || '').startsWith('application/octet-stream') ? await readRaw(req, req.url.startsWith('/api/import/complet') ? 64 << 20 : undefined) : await readBody(req);
      }
      const out = await rt.handler({ req, res, params, body, query: url.searchParams });
      if (out === undefined) return; // réponse déjà envoyée (export, cookie…)
      if (out && out.raw !== undefined) { res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end(out.raw); }
      this.json(res, 200, out);
    } catch (e) {
      if (e instanceof HttpError) return this.json(res, e.status, { error: e.message });
      if (e instanceof V.LiveError) return this.json(res, e.status, { error: e.message });
      if (e instanceof SUI.InvalidInput || e instanceof SIG.InvalidInput || e instanceof SyncError || e instanceof BackupError || e instanceof DataError) return this.json(res, 400, { error: e.message });
      console.error(e);
      this.json(res, 500, { error: 'Erreur interne : ' + e.message });
    }
  }

  json(res, status, v, headers = {}) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...headers });
    res.end(JSON.stringify(v));
  }

  serveStatic(pathname, res) {
    const rel = pathname === '/' ? 'index.html' : decodeURIComponent(pathname).replace(/^\/+/, '');
    const file = path.resolve(WEB_DIR, rel);
    if (!file.startsWith(WEB_DIR + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('introuvable');
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  }

  // ---------- contexte ----------

  save() { this.st.save(); }

  activeClient() { return this.st.client(this.st.d.activeClient); }

  // Client et équipe actifs, après la remise à zéro quotidienne ; lève une erreur s'il n'y en a pas.
  // Client actif et son équipe affichée, ou une autre de ses équipes (`teamId`).
  ctx(teamId) {
    const c = this.activeClient();
    if (!c) throw bad('Aucun profil client actif.');
    const t = team(c, teamId || c.activeTeam);
    if (!t) throw bad('Aucune équipe choisie pour ce client.');
    L.rollover(t);
    t.daily.personal = t.daily.personal || {};
    t.daily.absent = t.daily.absent || {};
    return { c, t };
  }

  subject(t, id) {
    const s = (t.subjects || []).find(x => x.id === id);
    if (!s) throw notFound('Sujet introuvable.');
    return s;
  }

  // ---------- authentification ----------

  // Le mot de passe est optionnel (désactivé par défaut) : sans lui, l'accès local suffit.
  authRequired() { return !!(this.st.d.passwordEnabled && this.st.d.passwordHash); }

  // Vérifie un mot de passe en appliquant le blocage après trop d'échecs.
  checkPassword(pw) {
    if (Date.now() < this.lockUntil) {
      throw new HttpError(429, `Trop de tentatives. Réessayez dans ${Math.ceil((this.lockUntil - Date.now()) / 60000)} min.`);
    }
    const want = this.st.d.passwordHash || '';
    const got = hashPassword(String(pw || ''), Buffer.from(this.st.d.passwordSalt || '', 'base64'));
    const ok = want && want.length === got.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want));
    if (!ok) {
      if (++this.fails >= MAX_FAILS) { this.fails = 0; this.lockUntil = Date.now() + LOCK_MS; }
      throw new HttpError(401, 'Mot de passe incorrect.');
    }
    this.fails = 0;
  }

  newSession() {
    const tok = crypto.randomBytes(32).toString('hex');
    this.sessions.set(tok, Date.now());
    return `${SESSION_COOKIE}=${tok}; Path=/; HttpOnly; SameSite=Strict`;
  }

  sessionToken(req) {
    const m = new RegExp(`(?:^|;\\s*)${SESSION_COOKIE}=([^;]+)`).exec(req.headers.cookie || '');
    return m ? m[1] : null;
  }

  validSession(req) {
    const tok = this.sessionToken(req);
    if (!tok || !this.sessions.has(tok)) return false;
    if (Date.now() - this.sessions.get(tok) > SESSION_IDLE_MS) { this.sessions.delete(tok); return false; }
    this.sessions.set(tok, Date.now());
    return true;
  }

  // ---------- état ----------

  summarizeTeam(t) { return { id: t.id, boardId: t.boardId, boardName: t.boardName, name: L.teamName(t), label: L.teamLabel(t), anomalies: L.anomaliesView(t), selectedSprintId: t.selectedSprintId || 0, kanban: KB.clean(t.kanban) }; }

  summarize(c) {
    return { id: c.id, name: c.name, jiraUrl: c.jiraUrl, email: c.email, tokenHint: c.tokenHint || '', tokenExpiry: c.tokenExpiry || '',
      userName: c.userName || '', pointsField: c.pointsField || '', archived: !!c.archived, activeTeam: c.activeTeam || '', teams: (c.teams || []).map(t => this.summarizeTeam(t)) };
  }

  // ---------- profils client ----------

  credentials(id) {
    const c = this.st.client(id);
    if (!c) throw bad('Profil client introuvable.');
    if (c.archived) throw bad('Ce profil est archivé : aucun jeton enregistré.');
    if (!c.tokenEnc) throw bad('Aucun jeton Jira enregistré sur ce poste pour ce profil : saisissez-le dans Paramètres → Profils client → Modifier.');
    let tok = this.tokens.get(id);
    if (!tok) {
      try { tok = unprotect(c.tokenEnc); } catch (e) {
        throw bad('Jeton illisible (a-t-il été enregistré sous un autre compte Windows ?) : ressaisissez-le.');
      }
      this.tokens.set(id, tok);
    }
    const j = this.jiraFactory(c.jiraUrl, c.email, tok);
    if (c.pointsField) j.pointsOverride = c.pointsField;   // champ de story points choisi dans le profil (sinon détecté)
    return j;
  }

  // ---------- équipes et sprints ----------

  // ---------- liste « À faire » ----------

  // ---------- sauvegardes ----------

  // ---------- synchronisation Jira ----------

  // Des données viennent d'être reprises d'un autre poste (appelé par le service de synchronisation).
  afterRemoteApplied() { this.needJiraRefresh = true; }

  // runSync synchronise l'équipe active : le sprint choisi, ou le sprint actif du board en mode automatique.
  async runSync(signal, teamId) {
    // Avant de relire Jira : reprendre ce qu'un autre poste a déjà enregistré, pour ne pas importer deux fois les mêmes choses.
    this.synchro.check();
    const { c, t } = this.ctx(teamId);
    if (t.id === c.activeTeam) this.needJiraRefresh = false;
    const j = this.credentials(c.id);
    const cid = c.id, tid = t.id;
    const label = L.teamLabel(t);   // '' : équipe sans étiquette, aucun filtre
    let sprint = null, issues = [], err = null;
    // Profil créé avant la salutation : on retrouve le nom du compte Jira une fois (facultatif).
    if (!c.userName) {
      try { c.userName = jiraName(await j.myself(signal)); if (c.userName) this.save(); } catch (e) { /* sans nom, la salutation reste simple */ }
    }
    // Équipe Kanban : la période choisie (ou en cours) et les tickets du board. Un board sans sprints découvert à la
    // synchronisation (projet géré par l'équipe) passe de lui-même en suivi Kanban.
    const today0 = L.dateStr(new Date());
    let kanban = KB.clean(t.kanban), kanbanFound = false;
    try {
      if (!kanban) {
        try {
          sprint = t.selectedSprintId ? await j.sprint(t.selectedSprintId, signal) : await j.activeSprint(t.boardId, signal);
          if (sprint) issues = await j.sprintIssues(sprint.id, signal, label);
        } catch (e) {
          if (!e.noSprints || t.selectedSprintId) throw e;
          kanban = KB.defaults(today0); kanbanFound = true;
        }
      }
      if (kanban) {
        sprint = KB.selected(kanban, kanbanFound ? 0 : t.selectedSprintId, today0);
        issues = await j.boardIssues(t.boardId, sprint.start, sprint.state === 'closed' ? sprint.end : '', signal, label);
      }
    } catch (e) { err = e; }
    // Étiquettes de tous les tickets du sprint (requête légère) : tickets sans étiquette d'équipe ou à deux étiquettes. Facultatif.
    let survey = null;
    if (!err && label && (kanban || sprint)) {
      try { survey = await j.labelSurvey(kanban ? { board: t.boardId, from: sprint.start, to: sprint.state === 'closed' ? sprint.end : '' } : { sprint: sprint.id }, signal); } catch (e) { if (signal && signal.aborted) throw e; console.error('anomalies d\'étiquettes indisponibles :', e.message); }
    }
    // Avancement des epics du sprint : facultatif, un échec ne fait pas échouer la synchronisation.
    const epicProgress = {};
    const epicKeys = err ? [] : [...new Set(issues.map(i => i.epic && i.epic.key).filter(Boolean))];
    let closedSprints = [];
    // Kanban : les 3 périodes précédentes servent de sprints terminés pour le rythme des epics (pas de vélocité).
    if (!err && kanban) closedSprints = KB.periods(kanban, sprint.start).filter(x => x.state === 'closed').slice(0, 3);
    // Kanban : tickets terminés des dernières semaines, base du débit (facultatif, un échec ne bloque rien).
    let throughputDone = null;
    if (!err && kanban) {
      try { throughputDone = await j.boardDone(t.boardId, KB.throughputFrom(sprint), sprint.state === 'closed' ? sprint.end : '', signal, label); } catch (e) { console.error('débit indisponible :', e.message); }
    }
    if (!err && !kanban) {
      try { closedSprints = (await j.sprints(t.boardId, signal)).filter(s => s.state === 'closed'); } catch (e) { console.error('sprints terminés indisponibles :', e.message); }
    }
    // Vélocité : story points terminés par les 3 derniers sprints terminés (facultatif, repli sur le rythme en tickets).
    let velocity = null;
    if (!err && !kanban) {
      try {
        const samples = [];
        // 3 derniers sprints terminés, hors « Sprint 0 » ; un sprint à 0 point terminé compte (il pèse sur la vélocité).
        for (const sp of closedSprints.filter(x => x.start && x.end && !L.isSprintZero(x.name)).sort((a, b) => (a.end < b.end ? 1 : -1)).slice(0, 3)) {
          samples.push({ name: sp.name, start: sp.start, end: sp.end, points: await j.sprintDonePoints(sp.id, signal, sp.closedOn || sp.end, label) });
        }
        velocity = L.teamVelocity(samples);
      } catch (e) { console.error('vélocité indisponible :', e.message); }
    }
    // Vélocité par sprint (comparaison de la rétro) : points terminés des sprints photographiés ; un sprint terminé n'est calculé qu'une fois.
    const sprintPoints = {}, finalIds = new Set(), unknownPoints = new Set();
    if (!err && !kanban) {
      // Cache des vélocités de sprints terminés : valable seulement s'il a été calculé avec l'étiquette actuelle (l'étiquette voyage entre postes, pas le cache).
      const cur = team(this.st.client(cid), tid) || {};
      const known = (cur.cacheLabel || '') === label ? cur.sprintVelocities || {} : {};
      // Une vélocité n'est définitive que calculée après la clôture du sprint : celle d'un sprint alors en cours (adopté en route, 0 ticket terminé) est recalculée.
      const final = new Set((cur.cacheLabel || '') === label ? cur.velocityFinal || [] : []);
      const ids = new Set((team(this.st.client(cid), tid) || {}).photos?.map(ph => ph.sprintId).filter(Boolean) || []);
      if (sprint) ids.add(sprint.id);
      // Les 3 derniers sprints terminés (hors Sprint 0) alimentent aussi la comparaison, même sans photo.
      for (const x of closedSprints.filter(x => x.end && !L.isSprintZero(x.name)).sort((p, q) => (p.end < q.end ? 1 : -1)).slice(0, 3)) ids.add(x.id);
      const closedIds = new Set(closedSprints.map(x => String(x.id)));
      for (const id of ids) {
        const cached = known[id];
        if (cached != null && final.has(String(id)) && sprint && String(id) !== String(sprint.id) && closedIds.has(String(id))) { sprintPoints[id] = cached; finalIds.add(String(id)); continue; }
        if (!(sprint && String(id) === String(sprint.id)) && !closedIds.has(String(id))) continue;
        const closedSp = closedSprints.find(x => String(x.id) === String(id));
        try {
          const pts = await j.sprintDonePoints(id, signal, closedSp ? closedSp.closedOn || closedSp.end : '', label);
          if (pts == null) unknownPoints.add(String(id)); else { sprintPoints[id] = pts; if (closedSp) finalIds.add(String(id)); }
        } catch (e) { console.error(`vélocité du sprint ${id} indisponible :`, e.message); }
      }
    }
    for (const key of epicKeys) {
      try {
        const p = await j.epicProgress(t.boardId, key, signal, label);
        let dueDate = '';
        try { dueDate = await j.dueDate(key, signal); } catch (e) { console.error(`échéance de l'epic ${key} indisponible :`, e.message); }
        const today = L.dateStr(new Date());
        const forecast = L.epicForecast(p, closedSprints, sprint, today, velocity);
        const pace = L.epicPace(p, L.epicStart(p, closedSprints, sprint, today), dueDate, today);
        const delay = L.epicDelay(p, pace, dueDate, today, forecast);
        epicProgress[key] = { done: p.done, total: p.total, dueDate, forecast, pace, delay, risk: L.epicRisk(p, dueDate, today, forecast), onTime: L.epicOnTime(p, dueDate, today, forecast) };
      } catch (e) { console.error(`avancement de l'epic ${key} indisponible :`, e.message); }
    }
    // Tickets rattachés aux actions de rétro encore ouvertes : un ticket terminé ferme l'action. Facultatif, un échec ne bloque rien.
    const ticketStates = {};
    if (!err) {
      const keys = [...new Set(((team(this.st.client(cid), tid) || {}).actions || []).filter(x => x.status === 'open' && x.key).map(x => x.key))];
      for (const key of keys) {
        try { ticketStates[key] = await j.issueState(key, signal); } catch (e) { console.error(`ticket ${key} d'une action indisponible :`, e.message); }
      }
    }
    const t2 = team(this.st.client(cid), tid);
    if (!t2) throw bad('Équipe supprimée pendant la synchronisation.');
    if (err) {
      t2.lastSyncError = 'Dernière synchronisation Jira en échec : ' + err.message;
      this.save();
      throw bad(err.message);
    }
    if (kanbanFound && !KB.clean(t2.kanban)) { t2.kanban = kanban; t2.selectedSprintId = 0; console.info(`Board ${t2.boardId} sans sprints : équipe suivie en Kanban.`); }
    if (kanban) t2.velocity = null;
    if (!kanban) delete t2.throughputDone;
    else if (throughputDone) t2.throughputDone = throughputDone;
    const before = new Set((t2.subjects || []).filter(s => s.status === 'hors_sprint').map(s => s.jiraKey));
    const missing = L.applySync(t2, this.st.client(cid).jiraUrl, sprint, issues);
    const today2 = L.dateStr(new Date());
    for (const x of t2.actions || []) if (x.status === 'open' && x.key && ticketStates[x.key]) SUI.applyTicketState(x, ticketStates[x.key], today2);
    if ((t2.cacheLabel || '') !== label) { t2.epicProgress = {}; t2.sprintVelocities = {}; t2.velocityFinal = []; }   // calculés sous une autre étiquette (ou sans)
    if (label) t2.cacheLabel = label; else delete t2.cacheLabel;
    t2.epicProgress = { ...(t2.epicProgress || {}), ...epicProgress };
    t2.sprintVelocities = { ...(t2.sprintVelocities || {}), ...sprintPoints };
    for (const id of unknownPoints) delete t2.sprintVelocities[id];   // points illisibles ou non estimés : « non mesurée », pas un 0 trompeur
    t2.velocityFinal = [...new Set([...(t2.velocityFinal || []), ...finalIds])].filter(id => id in t2.sprintVelocities);
    if (velocity) t2.velocity = velocity; // affichée avec le burndown
    if (!L.teamLabel(t2)) delete t2.anomalies;
    else if (survey) t2.anomalies = { ...L.classify(survey, L.teamLabel(t2), L.knownLabels(this.st.client(cid))), at: new Date().toISOString(), label: L.teamLabel(t2), sprintId: sprint.id };
    const left = (t2.subjects || []).filter(s => s.status === 'hors_sprint' && !before.has(s.jiraKey)).map(s => s.jiraKey);
    if (left.length) console.info(`Synchronisation (${issues.length} tickets reçus) : sortis du sprint ${left.join(', ')}`);
    this.save();
    return missing;
  }

  // autoSync synchronise périodiquement l'équipe affichée, tant que l'outil tourne.
  startAutoSync() {
    let lastAttempt = 0, running = false;
    setInterval(async () => {
      const minutes = this.st.d.syncMinutes;
      const c = this.activeClient();
      const t = c && !c.archived && c.tokenEnc ? team(c, c.activeTeam) : null;
      if (!t || running) return;
      // Données reprises d'un autre poste : les tickets sont relus tout de suite (leurs statuts Jira ne voyagent pas).
      const urgent = this.needJiraRefresh && Date.now() - lastAttempt > 20000;
      if (!urgent) {
        if (!minutes) return;
        const period = minutes * 60000;
        const last = L.isZeroTime(t.lastSync) ? 0 : new Date(t.lastSync).getTime();
        if (Date.now() - last < period || Date.now() - lastAttempt < period) return;
      }
      lastAttempt = Date.now();
      running = true;
      try { await this.runSync(AbortSignal.timeout(60000)); } catch (e) { console.error('synchronisation automatique en échec :', e.message); }
      running = false;
    }, 30000);
  }

  // ---------- sujets ----------

  // ---------- membres et météo personnelle ----------

  member(t, id) {
    const m = (t.members || []).find(x => x.id === id);
    if (!m) throw notFound('Membre introuvable.');
    return m;
  }

  // ---------- objectifs de l'équipe (OBJ) ----------

  // Objectifs avec leur météo à la dernière photo d'un jour précédent, pour afficher l'évolution en direct.
  objectivesView(t, prev) {
    const today = L.dateStr(new Date());
    return (t.objectives || []).map(o => {
      const past = (o.comments || []).filter(c => c.date < today).sort((a, b) => (a.date < b.date ? 1 : -1));
      return { ...o, todayComment: L.objectiveComment(o, today), prevComment: past[0] || null,
        ...(e => ({ prevWeather: e.ref, refSource: e.source, evolution: e.evolution }))(L.objectiveEvolution(o, prev)) };
    });
  }

  objective(t, id) {
    const o = (t.objectives || []).find(x => x.id === id);
    if (!o) throw notFound('Objectif introuvable.');
    return o;
  }

  // Clé du ticket Jira auquel un objectif est rattaché (« SCRUM-51 ») : vide pour le détacher.
  objectiveKey(v) {
    const k = trim(v).toUpperCase();
    if (k && !/^[A-Z][A-Z0-9_]*-\d+$/.test(k)) throw bad('Clé Jira invalide (attendu : SCRUM-51).');
    return k;
  }

  // Libellé et type du ticket, ou {} si Jira ne répond pas : le rattachement reste enregistré.
  async objectiveTicket(c, key) {
    if (!key) return {};
    try { return await this.credentials(c.id).issueInfo(key); } catch (e) { return {}; }
  }

  // ---------- actions de rétrospective et impediments ----------

  // Impediments triés (ouverts d'abord, les plus anciens en tête), avec leur âge en jours ouvrés.
  impedimentsView(t, today) {
    return SUI.sortImpediments(t.impediments || []).map(x => ({ ...x, ageDays: SUI.impedimentAge(x, today), stale: SUI.isStaleImpediment(x, today) }));
  }

  actionItem(t, id) {
    const x = (t.actions || []).find(y => y.id === id);
    if (!x) throw notFound('Action introuvable.');
    return x;
  }

  impedimentItem(t, id) {
    const x = (t.impediments || []).find(y => y.id === id);
    if (!x) throw notFound('Impediment introuvable.');
    return x;
  }

  // Libellé et type du ticket rattaché (lus dans Jira, laissés vides si Jira ne répond pas).
  async impedimentTicket(c, x) {
    const ti = x.key ? await this.objectiveTicket(c, x.key) : {};
    if (ti.summary) x.jiraSummary = ti.summary; else delete x.jiraSummary;
    if (ti.type) x.jiraType = ti.type; else delete x.jiraType;
  }

  // ---------- animation de rétrospective : déroulés, séances, post-its ----------

  retroTemplate(t, id) {
    const x = (t.retroTemplates || []).find(y => y.id === id);
    if (!x) throw notFound('Déroulé introuvable.');
    return x;
  }

  retroSession(t, id) {
    const x = (t.retroSessions || []).find(y => y.id === id);
    if (!x) throw notFound('Séance de rétrospective introuvable.');
    return x;
  }

  // ---------- séance ouverte aux participants (voir live.js, live-control.js, participants.js) ----------

  liveView(s) {
    const l = V.ensureLive(s), info = this.live.info();
    const open = this.live.isOpen(s.id);
    return { open, stepId: l.stepId, revealed: l.revealed, voteOpen: l.voteOpen,
      participants: Object.entries(l.participants).map(([pid, p]) => ({ name: p.name, online: open && V.isOnline(l, pid), free: !!p.free })),
      localUrl: open ? info.localUrl : '', lanUrls: open ? info.lanUrls : [], publicUrl: open ? info.publicUrl : null, tunnelError: open ? info.tunnelError : '' };
  }

  // ---------- météo du matin ouverte aux participants (la séance est t.daily.live ; voir live-control.js) ----------

  // answered : membres actifs ayant répondu ou déclarés absents ; rev : change à chaque saisie, pour que le navigateur du SM sache quand relire l'état.
  dailyLiveView(t) {
    const d = t.daily, l = V.ensureLive(d), info = this.live.info();
    const open = this.live.isDailyOpen(t.id);
    const active = (t.members || []).filter(m => m.active !== false);
    const answered = active.filter(m => (d.personal || {})[m.id] || (d.absent || {})[m.id]).length;
    const rev = Object.values(d.personal || {}).map(p => p.at || '').sort().pop() + '|' + Object.keys(d.personal || {}).length + '|' + Object.keys(d.absent || {}).length;
    return { open, participants: Object.entries(l.participants).map(([pid, p]) => ({ name: p.name, online: open && V.isOnline(l, pid), free: !!p.free })),
      answered, total: active.length, rev,
      localUrl: open ? info.localUrl : '', lanUrls: open ? info.lanUrls : [], publicUrl: open ? info.publicUrl : null, tunnelError: open ? info.tunnelError : '' };
  }

  // ---------- supports de rétrospective (pages à blocs libres) ----------

  retroDeck(t, id) {
    const x = (t.retroDecks || []).find(y => y.id === id);
    if (!x) throw notFound('Support introuvable.');
    return x;
  }

  // ---------- photo du jour ----------

  // ---------- export (sauvegarde du Scrum Master) ----------

}

// Nombre de tickets (US, bugs, enablers) de chaque epic à la première photo du sprint affiché qui le mentionne :
// sert à montrer l'évolution du périmètre depuis le début du sprint.
function readRaw(req, limit = 10 << 20) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', ch => {
      size += ch.length;
      if (size > limit) { reject(bad('Fichier trop volumineux (10 Mo maximum).')); req.destroy(); return; }
      chunks.push(ch);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', ch => {
      size += ch.length;
      if (size > 1 << 20) { reject(bad('Requête trop volumineuse.')); req.destroy(); return; }
      chunks.push(ch);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch (e) { reject(bad('Requête invalide.')); }
    });
    req.on('error', reject);
  });
}

module.exports = { App, APP_SIGNATURE };
