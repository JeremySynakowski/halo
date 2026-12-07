'use strict';
// API HTTP de l'outil : authentification du Scrum Master, profils client, équipes, sujets, météo, photo du jour.

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { JiraClient } = require('./jira');
let APP_VERSION = '';
try { APP_VERSION = require('../package.json').version || ''; } catch (e) { /* package.json absent : pas de version affichée */ }
const { protect, unprotect } = require('./secret');
const { team, cleanTodo } = require('./store');
const L = require('./logic');
const TDT = require('./tourdetable');
const OBJ = require('./objectifs');
const SUI = require('./suivi');
const SIG = require('./signaux');
const EQ = require('./equipes');
const RET = require('./retro');
const RQ = require('./retro-questions');
const RF = require('./retro-formats');
const RT = require('./retro-themes');
const RG = require('./retro-groupes');
const SUP = require('./support');
const V = require('./live');
const { LiveControl } = require('./live-control');
const TEN = require('./tendances');
const KB = require('./kanban');
const { SyncError } = require('./synchro');
const { BackupError } = require('./sauvegarde');

const APP_SIGNATURE = 'meteo-equipe';
const SESSION_COOKIE = 'meteo_session';
const SESSION_IDLE_MS = 8 * 3600 * 1000;
const MAX_FAILS = 5;
const LOCK_MS = 15 * 60 * 1000;
const WEB_DIR = path.join(__dirname, '..', 'web');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json' };

class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
const bad = msg => new HttpError(400, msg);
const notFound = msg => new HttpError(404, msg);
const trim = v => String(v ?? '').trim();

function hashPassword(pw, salt) {
  return crypto.pbkdf2Sync(pw, salt, 600000, 32, 'sha256').toString('base64');
}

// Nom affiché dans la salutation : le nom du compte Jira, jamais une adresse email.
const jiraName = who => (/@/.test(String(who || '')) ? '' : String(who || '').trim());

function tokenHint(t) { return t.length <= 4 ? '••••' : '••••' + t.slice(-4); }

class App {
  // synchro : service de synchronisation entre postes (voir synchro.js)
  constructor(store, port, quit, synchro, backups) {
    this.st = store;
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
    this.live = new LiveControl({ store, webDir: path.join(WEB_DIR, 'participant'), save: () => this.save() });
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
    r('GET', '/api/status', this.status, false);
    r('POST', '/api/login', this.login, false);
    r('POST', '/api/logout', this.logout);
    r('PUT', '/api/password', this.setPassword);
    r('POST', '/api/password/disable', this.disablePassword);
    r('POST', '/api/quit', () => { setTimeout(() => this.quit(), 200); return { ok: true }; });
    r('GET', '/api/state', this.state);
    r('POST', '/api/clients', this.createClient);
    r('PUT', '/api/clients/{id}', this.updateClient);
    r('GET', '/api/clients/{id}/boards', this.boards);
    r('POST', '/api/clients/{id}/activate', this.activateClient);
    r('POST', '/api/clients/{id}/archive', this.archiveClient);
    r('DELETE', '/api/clients/{id}', this.deleteClient);
    r('POST', '/api/clients/{id}/teams', this.addTeam);
    r('POST', '/api/teams/{id}/activate', this.activateTeam);
    r('GET', '/api/teams/overview', this.teamsOverview);
    r('POST', '/api/teams/sync-all', this.syncAllTeams);
    r('DELETE', '/api/teams/{id}', this.deleteTeam);
    r('GET', '/api/sprints', this.sprints);
    r('PUT', '/api/sprint', this.selectSprint);
    r('PUT', '/api/kanban', this.setKanban);
    r('PUT', '/api/settings', this.setSettings);
    r('POST', '/api/todo', this.addTodo);
    r('POST', '/api/todo/auto', this.setTodoAuto);
    r('PUT', '/api/todo/{id}', this.updateTodo);
    r('DELETE', '/api/todo/{id}', this.deleteTodo);
    r('PUT', '/api/issuetypes', this.setIssueTypes);
    r('PUT', '/api/signals', this.setSignals);
    r('PUT', '/api/actionjira', this.setActionJira);
    r('POST', '/api/sync', this.sync);
    r('POST', '/api/subjects', this.createSubject);
    r('PUT', '/api/subjects/{id}', this.updateSubject);
    r('POST', '/api/subjects/{id}/revise', this.reviseSubject);
    r('POST', '/api/subjects/{id}/alerts', this.addAlert);
    r('POST', '/api/subjects/{id}/alerts/{aid}/resolve', this.resolveAlert);
    r('POST', '/api/subjects/{id}/status', this.setSubjectStatus);
    r('POST', '/api/members', this.addMember);
    r('PUT', '/api/members/{id}', this.updateMember);
    r('POST', '/api/personal', this.setPersonal);
    r('POST', '/api/absent', this.setAbsent);
    r('PUT', '/api/keypoints', this.setKeyPoints);
    r('GET', '/api/jira/issue', this.jiraIssue);
    r('POST', '/api/objectives', this.createObjective);
    r('POST', '/api/objectives/import', this.importObjectives);
    r('PUT', '/api/objectives/{id}', this.updateObjective);
    r('DELETE', '/api/objectives/{id}', this.deleteObjective);
    r('GET', '/api/postes', () => this.synchro.status());
    r('POST', '/api/postes/config', ({ body }) => this.synchro.configure(body.folder, body.deviceName));
    r('POST', '/api/postes/rename', ({ body }) => this.synchro.rename(body.name));
    r('POST', '/api/postes/now', () => this.synchro.check(true));
    r('POST', '/api/postes/resolve', ({ body }) => this.synchro.resolve(body.side));
    r('POST', '/api/postes/off', () => this.synchro.disable());
    r('GET', '/api/postes/copies', () => this.synchro.listCopies());
    r('GET', '/api/postes/journal', ({ query }) => this.synchro.journal(query.limit));
    r('POST', '/api/postes/restore', ({ body }) => this.synchro.restore(body.name));
    r('GET', '/api/sauvegardes', () => this.backups.list());
    r('POST', '/api/sauvegardes', () => ({ name: this.backups.snapshot('manuelle') }));
    r('POST', '/api/sauvegardes/restore', this.restoreBackup);
    r('POST', '/api/actions', this.createAction);
    r('PUT', '/api/actions/{id}', this.updateAction);
    r('POST', '/api/actions/{id}/ticket', this.createActionTicket);
    r('DELETE', '/api/actions/{id}', this.deleteAction);
    r('POST', '/api/impediments', this.createImpediment);
    r('PUT', '/api/impediments/{id}', this.updateImpediment);
    r('DELETE', '/api/impediments/{id}', this.deleteImpediment);
    r('GET', '/api/retro/templates', this.retroTemplates);
    r('POST', '/api/retro/templates', this.createRetroTemplate);
    r('PUT', '/api/retro/templates/{id}', this.updateRetroTemplate);
    r('DELETE', '/api/retro/templates/{id}', this.deleteRetroTemplate);
    r('GET', '/api/retro/formats', this.retroFormats);
    r('POST', '/api/retro/suggest', this.retroSuggest);
    r('GET', '/api/retro/questions', this.retroQuestions);
    r('POST', '/api/retro/questions', this.createRetroQuestion);
    r('PUT', '/api/retro/questions/{id}', this.updateRetroQuestion);
    r('DELETE', '/api/retro/questions/{id}', this.deleteRetroQuestion);
    r('GET', '/api/retro/themes', this.retroThemes);
    r('POST', '/api/retro/themes', this.createRetroTheme);
    r('PUT', '/api/retro/themes/{id}', this.updateRetroTheme);
    r('DELETE', '/api/retro/themes/{id}', this.deleteRetroTheme);
    r('POST', '/api/retro/sessions/{id}/themes', this.createSessionTheme);
    r('POST', '/api/retro/sessions/{id}/themes/prune', this.pruneSessionThemes);
    r('PUT', '/api/retro/sessions/{id}/themes/{tid}', this.renameSessionTheme);
    r('DELETE', '/api/retro/sessions/{id}/themes/{tid}', this.deleteSessionTheme);
    r('POST', '/api/retro/sessions/{id}/themes/{tid}/suggest', this.suggestSessionTheme);
    r('POST', '/api/retro/sessions/{id}/draw', this.drawRetroQuestion);
    r('PUT', '/api/retro/sessions/{id}/checkin', this.updateRetroCheckin);
    r('PUT', '/api/retro/sessions/{id}/roti', this.updateRetroRoti);
    r('GET', '/api/retro/sessions', this.retroSessions);
    r('POST', '/api/retro/sessions', this.createRetroSession);
    r('PUT', '/api/retro/sessions/{id}', this.updateRetroSession);
    r('DELETE', '/api/retro/sessions/{id}', this.deleteRetroSession);
    r('POST', '/api/retro/sessions/{id}/notes', this.createRetroNote);
    r('PUT', '/api/retro/sessions/{id}/notes/{nid}', this.updateRetroNote);
    r('DELETE', '/api/retro/sessions/{id}/notes/{nid}', this.deleteRetroNote);
    r('GET', '/api/retro/sessions/{id}/live', this.liveStatus);
    r('GET', '/api/retro/sessions/{id}/live/data', this.liveData);
    r('PUT', '/api/retro/sessions/{id}/live', this.liveStep);
    r('POST', '/api/retro/sessions/{id}/live/open', this.liveOpen);
    r('POST', '/api/retro/sessions/{id}/live/close', this.liveClose);
    r('POST', '/api/retro/sessions/{id}/live/release', this.liveRelease);
    r('POST', '/api/retro/sessions/{id}/live/reveal', this.liveReveal);
    r('POST', '/api/retro/sessions/{id}/live/vote', this.liveVote);
    r('GET', '/api/retro/decks', this.retroDecks);
    r('POST', '/api/retro/decks', this.createRetroDeck);
    r('GET', '/api/retro/decks/{id}', ({ params }) => this.retroDeck(this.ctx().t, params.id));
    r('PUT', '/api/retro/decks/{id}', this.updateRetroDeck);
    r('DELETE', '/api/retro/decks/{id}', this.deleteRetroDeck);
    r('POST', '/api/retro/decks/{id}/pages', this.addRetroPage);
    r('PUT', '/api/retro/decks/{id}/pages/{pid}', this.saveRetroPage);
    r('DELETE', '/api/retro/decks/{id}/pages/{pid}', this.deleteRetroPage);
    r('POST', '/api/import/tour-de-table', this.importTourDeTable);
    r('GET', '/api/daily/live', this.dailyLiveStatus);
    r('POST', '/api/daily/live/open', this.dailyLiveOpen);
    r('POST', '/api/daily/live/close', this.dailyLiveClose);
    r('POST', '/api/daily/live/release', this.dailyLiveRelease);
    r('POST', '/api/photo', this.takePhoto);
    r('GET', '/api/photos', this.photos);
    r('GET', '/api/sprint-subjects', this.sprintSubjects);
    r('GET', '/api/tendances', this.tendances);
    r('GET', '/api/export.json', this.exportJSON);
    r('GET', '/api/export.csv', this.exportCSV);
  }

  async handle(req, res) {
    // Refuse toute requête qui ne vise pas l'adresse locale (protection contre le DNS rebinding).
    const host = req.headers.host || '';
    if (host !== `127.0.0.1:${this.port}` && host !== `localhost:${this.port}`) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('hôte refusé');
    }
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Cache-Control', 'no-store');
    const url = new URL(req.url, `http://${host}`);
    if (!url.pathname.startsWith('/api/')) return this.serveStatic(url.pathname, res);

    const rt = this.routes.find(x => x.method === req.method && x.re.test(url.pathname));
    if (!rt) return this.json(res, 404, { error: 'Route inconnue.' });
    const m = rt.re.exec(url.pathname);
    const params = Object.fromEntries(rt.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
    try {
      if (rt.auth && this.authRequired() && !this.validSession(req)) throw new HttpError(401, 'Session expirée : reconnectez-vous.');
      let body = {};
      if (req.method === 'POST' || req.method === 'PUT') {
        body = (req.headers['content-type'] || '').startsWith('application/octet-stream') ? await readRaw(req) : await readBody(req);
      }
      const out = await rt.handler({ req, res, params, body, query: url.searchParams });
      if (out === undefined) return; // réponse déjà envoyée (export, cookie…)
      if (out && out.raw !== undefined) { res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end(out.raw); }
      this.json(res, 200, out);
    } catch (e) {
      if (e instanceof HttpError) return this.json(res, e.status, { error: e.message });
      if (e instanceof V.LiveError) return this.json(res, e.status, { error: e.message });
      if (e instanceof SUI.InvalidInput || e instanceof SIG.InvalidInput || e instanceof SyncError || e instanceof BackupError) return this.json(res, 400, { error: e.message });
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

  status({ req }) {
    const required = this.authRequired();
    return { passwordEnabled: required, authenticated: !required || this.validSession(req) };
  }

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

  login({ res, body }) {
    if (!this.authRequired()) return { ok: true };
    this.checkPassword(body.password);
    this.json(res, 200, { ok: true }, { 'Set-Cookie': this.newSession() });
  }

  // Active la protection par mot de passe, ou change le mot de passe (le mot de passe actuel est alors exigé).
  setPassword({ res, body }) {
    const pw = String(body.password || '');
    if (pw.length < 8) throw bad('Le mot de passe doit contenir au moins 8 caractères.');
    if (this.authRequired()) this.checkPassword(body.current);
    const salt = Buffer.from(L.newID() + L.newID());
    this.st.d.passwordSalt = salt.toString('base64');
    this.st.d.passwordHash = hashPassword(pw, salt);
    this.st.d.passwordEnabled = true;
    this.sessions.clear();
    this.save();
    this.json(res, 200, { ok: true }, { 'Set-Cookie': this.newSession() });
  }

  disablePassword({ body }) {
    if (!this.authRequired()) return { ok: true };
    this.checkPassword(body.current);
    Object.assign(this.st.d, { passwordEnabled: false, passwordHash: '', passwordSalt: '' });
    this.sessions.clear();
    this.save();
    return { ok: true };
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

  logout({ req }) {
    const tok = this.sessionToken(req);
    if (tok) this.sessions.delete(tok);
    return { ok: true };
  }

  // ---------- état ----------

  summarizeTeam(t) { return { id: t.id, boardId: t.boardId, boardName: t.boardName, selectedSprintId: t.selectedSprintId || 0, kanban: KB.clean(t.kanban) }; }

  summarize(c) {
    return { id: c.id, name: c.name, jiraUrl: c.jiraUrl, email: c.email, tokenHint: c.tokenHint || '', tokenExpiry: c.tokenExpiry || '',
      userName: c.userName || '', archived: !!c.archived, activeTeam: c.activeTeam || '', teams: (c.teams || []).map(t => this.summarizeTeam(t)) };
  }

  state() {
    const now = new Date();
    this.st.d.todo = cleanTodo(this.st.d.todo, now);
    const today = L.dateStr(now);
    const out = { version: APP_VERSION, sync: this.synchro.brief(), passwordEnabled: this.authRequired(), today, weekend: L.isWeekend(now), syncMinutes: this.st.d.syncMinutes, stallDays: this.st.d.stallDays, clients: this.st.d.clients.map(c => this.summarize(c)), todo: this.st.d.todo };
    const c = this.activeClient();
    if (!c) return out;
    out.client = this.summarize(c);
    const warnings = [];
    if (c.tokenExpiry) {
      const [y, m, d] = c.tokenExpiry.split('-').map(Number);
      const exp = new Date(y, m - 1, d);
      if (!isNaN(exp) && (exp - now) / 86400000 <= 14) {
        warnings.push(`Le jeton d'API Jira expire le ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y} : pensez à le renouveler.`);
      }
    }
    const t = team(c, c.activeTeam);
    if (!t) { out.warnings = warnings; return out; }
    if (L.rollover(t, now)) this.save();
    if (t.lastSyncError) warnings.push(t.lastSyncError);
    if (!c.archived && !c.tokenEnc) warnings.push(`Aucun jeton Jira enregistré sur ce poste pour « ${c.name} » (profil repris d'un autre poste) : saisissez-le dans Paramètres → Profils client → Modifier.`);

    const photos = (t.photos || []).map(p => ({ id: p.id, date: p.date, sprintId: p.sprintId, sprintName: p.sprintName, replaced: !!p.replaced, avg: p.team && p.team.avg != null ? p.team.avg : null }))
      .sort((a, b) => (a.date < b.date ? 1 : -1));
    // Météo des sujets à la dernière photo d'un jour précédent, pour signaler les dégradations (MET-04).
    const prevWeather = {};
    let prev = null;
    for (const p of t.photos || []) if (!p.replaced && p.date < today && (!prev || p.date > prev.date)) prev = p;
    if (prev) for (const s of prev.subjects || []) prevWeather[s.id] = s.weather;
    // Mouvements Jira affichés au tableau : depuis la dernière photo d'un jour précédent, sinon depuis la veille ouvrée.
    const moveRef = prev ? prev.takenAt : L.previousWorkday(now);

    const subjects = [];
    const typeCount = {};
    const byKey = new Map((t.subjects || []).filter(s => s.jiraKey).map(s => [s.jiraKey, s]));
    for (const s of t.subjects || []) {
      if (!L.inSprint(s, t)) continue;
      if (s.jiraType) typeCount[s.jiraType] = (typeCount[s.jiraType] || 0) + 1;
      if (!L.shownType(s, t)) continue;
      const v = { ...s, doneByParent: L.doneByParent(s, byKey) };
      subjects.push({ ...v, stalledDays: L.stalledDays(v, today, this.st.d.stallDays), ageDays: t.sprint && t.sprint.kanban ? L.ageDays(v, today) : null, move: L.moveSince(s, moveRef) });
    }
    const issueTypes = Object.keys(typeCount).sort()
      .map(name => ({ name, count: typeCount[name], shown: L.shownType({ jiraKey: 'x', jiraType: name }, t) }));

    out.active = {
      prevWeather, moveRef, velocity: t.velocity || null, sprintVelocities: t.sprintVelocities || {}, burndown: L.burndown((t.subjects || []).filter(s => L.inSprint(s, t)), t.sprint, today), throughput: L.teamThroughput(t, today), ...(cycle => ({ cycle, wip: L.teamWip(t, today, cycle) }))(L.teamCycle(t, today)), epicProgress: t.epicProgress || {}, epicScopeStart: epicScopeStart(t), signals: SIG.compute(t, today), signalThresholds: SIG.seuils(t), actionJira: { project: t.actionProject || '', type: t.actionIssueType || '' }, client: this.summarize(c), teamInfo: this.summarizeTeam(t), sprint: t.sprint || null,
      lastSync: L.isZeroTime(t.lastSync) ? null : t.lastSync, subjects, issueTypes, typesCustom: (t.issueTypes || []).length > 0,
      members: t.members || [], objectives: this.objectivesView(t, prev), actions: t.actions || [], impediments: this.impedimentsView(t, today), daily: t.daily, team: L.teamStats(t), photos, photoToday: photoOn(t, today) >= 0, photoTodayId: photoOn(t, today) >= 0 ? t.photos[photoOn(t, today)].id : '', warnings,
    };
    return out;
  }

  // ---------- profils client ----------

  async createClient({ body }) {
    const name = trim(body.name), jiraUrl = trim(body.jiraUrl), email = trim(body.email), token = trim(body.token);
    if (!name || !jiraUrl || !email || !token) throw bad('Nom du client, URL Jira, adresse email et jeton sont obligatoires.');
    if (!jiraUrl.startsWith('https://') && !jiraUrl.startsWith('http://127.0.0.1:')) throw bad("L'URL Jira doit commencer par https://");
    let who;
    try { who = await new JiraClient(jiraUrl, email, token).myself(); } catch (e) { throw bad('Test de connexion échoué : ' + e.message); }
    const c = { id: L.newID(), name, jiraUrl: jiraUrl.replace(/\/+$/, ''), email, tokenEnc: protect(token), tokenHint: tokenHint(token),
      tokenExpiry: trim(body.tokenExpiry), userName: jiraName(who), archived: false, activeTeam: '', teams: [] };
    this.tokens.set(c.id, token);
    this.st.d.clients.push(c);
    this.st.d.activeClient = c.id;
    this.save();
    return { id: c.id, connectedAs: who };
  }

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
    return new JiraClient(c.jiraUrl, c.email, tok);
  }

  async boards({ params }) {
    try { return await this.credentials(params.id).boards(); } catch (e) { throw e instanceof HttpError ? e : bad(e.message); }
  }

  async updateClient({ params, body }) {
    const c = this.st.client(params.id);
    if (!c) throw notFound('Profil client introuvable.');
    const url = trim(body.jiraUrl) ? trim(body.jiraUrl).replace(/\/+$/, '') : c.jiraUrl;
    const email = trim(body.email) || c.email;
    const credsChanged = !!trim(body.token) || url !== c.jiraUrl || email !== c.email;
    let enc, hint, tok, userName = '';
    if (credsChanged) {
      tok = trim(body.token) || this.credentials(params.id).token;
      try { userName = jiraName(await new JiraClient(url, email, tok).myself()); } catch (e) {
        throw bad('Nouveaux identifiants refusés, les anciens sont conservés : ' + e.message);
      }
      enc = protect(tok);
      hint = tokenHint(tok);
    }
    if (trim(body.name)) c.name = trim(body.name);
    c.tokenExpiry = trim(body.tokenExpiry);
    if (credsChanged) {
      Object.assign(c, { jiraUrl: url, email, tokenEnc: enc, tokenHint: hint, userName, archived: false });
      this.tokens.set(c.id, tok);
      for (const t of c.teams) t.lastSyncError = '';
    }
    this.save();
    return this.summarize(c);
  }

  activateClient({ params }) {
    if (!this.st.client(params.id)) throw notFound('Profil client introuvable.');
    this.st.d.activeClient = params.id;
    this.save();
    return { ok: true };
  }

  archiveClient({ params }) {
    const c = this.st.client(params.id);
    if (!c) throw notFound('Profil client introuvable.');
    Object.assign(c, { archived: true, tokenEnc: '', tokenHint: '' });
    this.tokens.delete(c.id);
    this.save();
    return { ok: true };
  }

  deleteClient({ params }) {
    const d = this.st.d;
    d.clients = d.clients.filter(c => c.id !== params.id);
    this.tokens.delete(params.id);
    if (d.activeClient === params.id) d.activeClient = d.clients.length ? d.clients[0].id : '';
    this.save();
    return { ok: true };
  }

  // ---------- équipes et sprints ----------

  addTeam({ params, body }) {
    const c = this.st.client(params.id);
    if (!c) throw notFound('Profil client introuvable.');
    const boardId = Number(body.boardId) || 0;
    if (!boardId) throw bad('Choisissez un board.');
    let t = c.teams.find(x => x.boardId === boardId);
    if (!t) {
      t = { id: L.newID(), boardId, boardName: trim(body.boardName), selectedSprintId: 0, issueTypes: [], sprint: null,
        lastSync: null, lastSyncError: '', subjects: [], members: [], daily: {}, photos: [] };
      // Board Kanban : suivi par périodes de 2 semaines (réglables dans les Paramètres).
      if (body.boardType === 'kanban') t.kanban = KB.defaults(L.dateStr(new Date()));
      L.rollover(t);
      c.teams.push(t);
    }
    c.activeTeam = t.id;
    this.st.d.activeClient = c.id;
    this.save();
    return this.summarizeTeam(t);
  }

  activateTeam({ params }) {
    const c = this.activeClient();
    if (!c || !team(c, params.id)) throw notFound('Équipe introuvable.');
    c.activeTeam = params.id;
    this.save();
    return { ok: true };
  }

  deleteTeam({ params }) {
    const c = this.activeClient();
    if (!c) throw notFound('Profil client introuvable.');
    c.teams = c.teams.filter(t => t.id !== params.id);
    if (c.activeTeam === params.id) c.activeTeam = c.teams.length ? c.teams[0].id : '';
    this.save();
    return { ok: true };
  }

  // Sprints du board, ou périodes d'une équipe Kanban (en cours puis précédentes).
  async sprints() {
    const { c, t } = this.ctx();
    if (KB.clean(t.kanban)) return KB.periods(t.kanban, L.dateStr(new Date()));
    try { return await this.credentials(c.id).sprints(t.boardId); } catch (e) { throw e instanceof HttpError ? e : bad(e.message); }
  }

  selectSprint({ body }) {
    const { t } = this.ctx();
    t.selectedSprintId = Number(body.sprintId) || 0;
    this.save();
    return this.summarizeTeam(t);
  }

  // Suivi Kanban de l'équipe active : { weeks, start } pour l'activer ou changer la cadence, { off: true } pour revenir aux sprints.
  setKanban({ body }) {
    const { t } = this.ctx();
    if (body.off) {
      delete t.kanban;
    } else {
      const cur = KB.clean(t.kanban) || KB.defaults(L.dateStr(new Date()));
      const cfg = KB.clean({ weeks: body.weeks !== undefined ? body.weeks : cur.weeks, start: body.start !== undefined ? trim(body.start) : cur.start });
      if (!cfg) throw bad(`Cadence invalide : durée de ${KB.WEEKS.join(', ')} semaine(s) et date de début au format AAAA-MM-JJ.`);
      t.kanban = cfg;
    }
    t.selectedSprintId = 0;   // la période ou le sprint choisi n'a plus de sens avec un autre découpage
    this.save();
    return this.summarizeTeam(t);
  }

  // ---------- liste « À faire » ----------

  addTodo({ body }) {
    const text = trim(body.text).replace(/\s+/g, ' ').slice(0, 300), due = trim(body.due), key = trim(body.key).toUpperCase();
    if (!text) throw bad('Indiquez la tâche à faire.');
    if (due && !/^\d{4}-\d{2}-\d{2}$/.test(due)) throw bad("Échéance invalide.");
    if (key && !/^[A-Z][A-Z0-9_]*-\d+$/.test(key)) throw bad('Ticket Jira : indiquez une clé comme PAY-12, ou laissez vide.');
    const x = { id: L.newID(), text, due, week: !!body.week && !!due, key, done: '', created: L.dateStr(new Date()) };
    this.st.d.todo.items.push(x);
    this.save();
    return x;
  }

  updateTodo({ params, body }) {
    const x = this.st.d.todo.items.find(y => y.id === params.id);
    if (!x) throw notFound('Tâche introuvable.');
    if (body.done !== undefined) x.done = body.done ? L.dateStr(new Date()) : '';
    if (body.due !== undefined) {
      const due = trim(body.due);
      if (due && !/^\d{4}-\d{2}-\d{2}$/.test(due)) throw bad('Échéance invalide.');
      x.due = due; x.week = !!body.week && !!due;
    }
    this.save();
    return x;
  }

  deleteTodo({ params }) {
    const n = this.st.d.todo.items.length;
    this.st.d.todo.items = this.st.d.todo.items.filter(y => y.id !== params.id);
    if (this.st.d.todo.items.length === n) throw notFound('Tâche introuvable.');
    this.save();
    return { ok: true };
  }

  // Décision sur un rappel automatique : « C'est fait » (aujourd'hui) ou « Plus tard » (jusqu'à demain).
  setTodoAuto({ body }) {
    const id = trim(body.id);
    if (!/^[\w-]+\|[\w:.-]*$/.test(id) || id.length > 120) throw bad('Rappel inconnu.');
    const today = new Date(), tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
    this.st.d.todo.auto[id] = body.what === 'done' ? { done: L.dateStr(today) } : { until: L.dateStr(tomorrow) };
    this.save();
    return { ok: true };
  }

  setSettings({ body }) {
    if (body.syncMinutes !== undefined) {
      const n = Number(body.syncMinutes);
      if (!Number.isInteger(n) || n < 0 || n > 240) throw bad('Intervalle de synchronisation invalide.');
      this.st.d.syncMinutes = n;
    }
    if (body.stallDays !== undefined) {
      const n = Number(body.stallDays);
      if (!Number.isInteger(n) || n < 0 || n > 20) throw bad('Seuil de stagnation invalide.');
      this.st.d.stallDays = n;
    }
    this.save();
    return { ok: true };
  }

  // Seuils des signaux faibles, propres à l'équipe active (0 = ne pas signaler).
  setSignals({ body }) {
    const { t } = this.ctx();
    SIG.setSeuils(t, body);
    this.save();
    return { ok: true, thresholds: SIG.seuils(t) };
  }

  setIssueTypes({ body }) {
    const { t } = this.ctx();
    t.issueTypes = (body.types || []).map(trim).filter(Boolean);
    this.save();
    return { ok: true };
  }

  // ---------- sauvegardes ----------

  // Remplace les données par une ancienne sauvegarde. La version actuelle est d'abord copiée (« avant-restauration »).
  // Le mot de passe actuel est conservé : restaurer ne doit ni l'enlever ni enfermer dehors.
  restoreBackup({ body }) {
    const text = this.backups.read(body.name);
    const before = this.backups.snapshot('avant-restauration');
    const keep = ['passwordEnabled', 'passwordHash', 'passwordSalt'].map(k => [k, this.st.d[k]]);
    this.st.d = JSON.parse(text);
    for (const [k, v] of keep) this.st.d[k] = v;
    this.st.migrate();
    this.tokens.clear();
    this.needJiraRefresh = true;
    this.st.save();
    return { ok: true, before };
  }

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
          if (sprint) issues = await j.sprintIssues(sprint.id, signal);
        } catch (e) {
          if (!e.noSprints || t.selectedSprintId) throw e;
          kanban = KB.defaults(today0); kanbanFound = true;
        }
      }
      if (kanban) {
        sprint = KB.selected(kanban, kanbanFound ? 0 : t.selectedSprintId, today0);
        issues = await j.boardIssues(t.boardId, sprint.start, sprint.state === 'closed' ? sprint.end : '', signal);
      }
    } catch (e) { err = e; }
    // Avancement des epics du sprint : facultatif, un échec ne fait pas échouer la synchronisation.
    const epicProgress = {};
    const epicKeys = err ? [] : [...new Set(issues.map(i => i.epic && i.epic.key).filter(Boolean))];
    let closedSprints = [];
    // Kanban : les 3 périodes précédentes servent de sprints terminés pour le rythme des epics (pas de vélocité).
    if (!err && kanban) closedSprints = KB.periods(kanban, sprint.start).filter(x => x.state === 'closed').slice(0, 3);
    // Kanban : tickets terminés des dernières semaines, base du débit (facultatif, un échec ne bloque rien).
    let throughputDone = null;
    if (!err && kanban) {
      try { throughputDone = await j.boardDone(t.boardId, KB.throughputFrom(sprint), sprint.state === 'closed' ? sprint.end : '', signal); } catch (e) { console.error('débit indisponible :', e.message); }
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
          samples.push({ name: sp.name, start: sp.start, end: sp.end, points: await j.sprintDonePoints(sp.id, signal, sp.closedOn || sp.end) });
        }
        velocity = L.teamVelocity(samples);
      } catch (e) { console.error('vélocité indisponible :', e.message); }
    }
    // Vélocité par sprint (comparaison de la rétro) : points terminés des sprints photographiés ; un sprint terminé n'est calculé qu'une fois.
    const sprintPoints = {};
    if (!err && !kanban) {
      const known = (team(this.st.client(cid), tid) || {}).sprintVelocities || {};
      const ids = new Set((team(this.st.client(cid), tid) || {}).photos?.map(ph => ph.sprintId).filter(Boolean) || []);
      if (sprint) ids.add(sprint.id);
      // Les 3 derniers sprints terminés (hors Sprint 0) alimentent aussi la comparaison, même sans photo.
      for (const x of closedSprints.filter(x => x.end && !L.isSprintZero(x.name)).sort((p, q) => (p.end < q.end ? 1 : -1)).slice(0, 3)) ids.add(x.id);
      const closedIds = new Set(closedSprints.map(x => String(x.id)));
      for (const id of ids) {
        const cached = known[id];
        if (cached != null && sprint && String(id) !== String(sprint.id) && closedIds.has(String(id))) { sprintPoints[id] = cached; continue; }
        if (!(sprint && String(id) === String(sprint.id)) && !closedIds.has(String(id))) continue;
        const closedSp = closedSprints.find(x => String(x.id) === String(id));
        try { sprintPoints[id] = await j.sprintDonePoints(id, signal, closedSp ? closedSp.closedOn || closedSp.end : ''); } catch (e) { console.error(`vélocité du sprint ${id} indisponible :`, e.message); }
      }
    }
    for (const key of epicKeys) {
      try {
        const p = await j.epicProgress(t.boardId, key, signal);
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
    t2.epicProgress = { ...(t2.epicProgress || {}), ...epicProgress };
    t2.sprintVelocities = { ...(t2.sprintVelocities || {}), ...sprintPoints };
    if (velocity) t2.velocity = velocity; // affichée avec le burndown
    const left = (t2.subjects || []).filter(s => s.status === 'hors_sprint' && !before.has(s.jiraKey)).map(s => s.jiraKey);
    if (left.length) console.info(`Synchronisation (${issues.length} tickets reçus) : sortis du sprint ${left.join(', ')}`);
    this.save();
    return missing;
  }

  // Vue d'ensemble des équipes du client actif : l'équipe affichée d'abord, puis par nom.
  teamsOverview() {
    const c = this.activeClient();
    if (!c) throw bad('Aucun profil client actif.');
    const now = new Date();
    const list = (c.teams || []).map(t => ({ ...EQ.overview(t, now), active: t.id === c.activeTeam }));
    list.sort((a, b) => (b.active - a.active) || a.name.localeCompare(b.name, 'fr'));
    return { client: c.name, archived: !!c.archived, syncing: !!this.syncAllRunning, teams: list };
  }

  // Relit Jira pour chaque équipe du client actif, l'une après l'autre, sans changer l'équipe affichée.
  async syncAllTeams() {
    const c = this.activeClient();
    if (!c) throw bad('Aucun profil client actif.');
    if (c.archived) throw bad('Ce client est archivé : ses équipes ne sont plus synchronisées.');
    if (this.syncAllRunning) throw new HttpError(409, 'Une synchronisation de toutes les équipes est déjà en cours.');
    this.syncAllRunning = true;
    const results = [];
    try {
      for (const id of (c.teams || []).map(t => t.id)) {
        const t = team(this.st.client(c.id), id);
        if (!t) continue;
        try { await this.runSync(AbortSignal.timeout(60000), id); results.push({ id, name: t.boardName, ok: true }); } catch (e) { results.push({ id, name: t.boardName, ok: false, error: e.message }); }
      }
    } finally { this.syncAllRunning = false; }
    return { results, ...this.teamsOverview() };
  }

  async sync() {
    return { ok: true, missingMembers: await this.runSync(AbortSignal.timeout(60000)) };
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

  createSubject({ body }) {
    const { t } = this.ctx();
    const title = trim(body.title), objective = trim(body.objective), targetDate = trim(body.targetDate);
    if (!title || !targetDate) throw bad('Le titre et la date cible sont obligatoires.');
    if (targetDate < L.dateStr(new Date())) throw bad("La date cible ne peut pas être antérieure à aujourd'hui.");
    const weather = body.weather || 'soleil';
    if (!L.validWeather(weather)) throw bad('Météo inconnue.');
    const s = { id: L.newID(), jiraKey: '', title, objective, owner: trim(body.owner), targetDate, initialTargetDate: targetDate,
      weather, weatherComment: '', dailyObjective: '', prevDailyObjective: '', status: 'actif',
      sprintIds: t.sprint ? [t.sprint.id] : [], revisions: [], alerts: [], history: [], createdAt: L.nowISO() };
    t.subjects = t.subjects || [];
    t.subjects.push(s);
    this.save();
    return s;
  }

  updateSubject({ params, body }) {
    const { t } = this.ctx();
    const s = this.subject(t, params.id);
    if (body.weather !== undefined) {
      const nw = body.weather;
      if (!L.validWeather(nw)) throw bad('Météo inconnue.');
      const comment = body.weatherComment !== undefined ? trim(body.weatherComment) : s.weatherComment;
      if ((nw === 'brouillard' || nw === 'orage') && nw !== s.weather && !comment) {
        throw bad('Un commentaire est obligatoire pour passer en Brouillard ou en Orage.');
      }
      L.record(s, 'météo', s.weather, nw);
      // Le commentaire d'un Brouillard ou d'un Orage n'a plus lieu d'être quand la météo s'améliore.
      if (nw !== s.weather && body.weatherComment === undefined && (nw === 'soleil' || nw === 'nuage')) s.weatherComment = '';
      s.weather = nw;
    }
    if (body.weatherComment !== undefined) s.weatherComment = trim(body.weatherComment);
    if (body.title !== undefined && trim(body.title)) { L.record(s, 'titre', s.title, trim(body.title)); s.title = trim(body.title); }
    if (body.objective !== undefined) { L.record(s, 'objectif', s.objective, trim(body.objective)); s.objective = trim(body.objective); }
    if (body.owner !== undefined) { L.record(s, 'responsable', s.owner, trim(body.owner)); s.owner = trim(body.owner); }
    if (body.dailyObjective !== undefined) s.dailyObjective = trim(body.dailyObjective);
    this.save();
    return s;
  }

  reviseSubject({ params, body }) {
    const { t } = this.ctx();
    const s = this.subject(t, params.id);
    const date = trim(body.date), reason = trim(body.reason);
    if (!date || !reason) throw bad('La nouvelle date et la justification sont obligatoires.');
    if (date === s.targetDate) throw bad('La nouvelle date est identique à la date actuelle.');
    s.revisions = s.revisions || [];
    s.revisions.push({ at: L.nowISO(), from: s.targetDate, to: date, reason, requestedBy: trim(body.requestedBy) });
    L.record(s, 'date cible', s.targetDate, date);
    if (!s.initialTargetDate) s.initialTargetDate = s.targetDate;
    s.targetDate = date;
    this.save();
    return s;
  }

  addAlert({ params, body }) {
    const { t } = this.ctx();
    const s = this.subject(t, params.id);
    const reason = trim(body.reason), raisedBy = trim(body.raisedBy);
    if (!reason || !raisedBy) throw bad("Le motif et le nom de la personne qui remonte l'alerte sont obligatoires.");
    s.alerts = s.alerts || [];
    s.alerts.push({ id: L.newID(), reason, raisedBy, createdAt: L.nowISO(), resolvedAt: null, resolution: '' });
    this.save();
    return s;
  }

  resolveAlert({ params, body }) {
    const { t } = this.ctx();
    const s = this.subject(t, params.id);
    const a = (s.alerts || []).find(x => x.id === params.aid && !x.resolvedAt);
    if (!a) throw notFound('Alerte introuvable ou déjà résolue.');
    a.resolvedAt = L.nowISO();
    a.resolution = trim(body.comment);
    this.save();
    return s;
  }

  setSubjectStatus({ params, body }) {
    const { t } = this.ctx();
    const s = this.subject(t, params.id);
    if (!['termine', 'archive', 'actif'].includes(body.status)) throw bad('Statut inconnu.');
    L.record(s, 'statut', s.status, body.status);
    s.status = body.status;
    // Date de clôture d'un sujet marqué terminé dans l'outil.
    if (body.status === 'termine') s.closedAt = L.dateStr(new Date());
    else delete s.closedAt;
    this.save();
    return s;
  }

  // ---------- membres et météo personnelle ----------

  member(t, id) {
    const m = (t.members || []).find(x => x.id === id);
    if (!m) throw notFound('Membre introuvable.');
    return m;
  }

  addMember({ body }) {
    const { t } = this.ctx();
    const name = trim(body.name);
    if (!name) throw bad('Le nom est obligatoire.');
    t.members = t.members || [];
    if (t.members.some(m => m.name.toLowerCase() === name.toLowerCase())) throw bad('Ce membre existe déjà.');
    const m = { id: L.newID(), name, active: true };
    t.members.push(m);
    this.save();
    return m;
  }

  updateMember({ params, body }) {
    const { t } = this.ctx();
    const m = this.member(t, params.id);
    if (body.name !== undefined && trim(body.name)) m.name = trim(body.name);
    if (body.active !== undefined) m.active = !!body.active;
    this.save();
    return m;
  }

  setPersonal({ body }) {
    const { t } = this.ctx();
    const m = this.member(t, body.memberId);
    if (!m.active) throw notFound('Membre introuvable.');
    if (!L.validWeather(body.weather)) throw bad('Météo inconnue.');
    t.daily.personal[m.id] = { weather: body.weather, comment: trim(body.comment),
      needHelp: !!body.needHelp && body.weather === 'orage', bySM: !!body.bySM, at: L.nowISO() };
    delete t.daily.absent[m.id];
    this.save();
    return { ok: true };
  }

  setAbsent({ body }) {
    const { t } = this.ctx();
    this.member(t, body.memberId);
    if (body.absent) { t.daily.absent[body.memberId] = true; delete t.daily.personal[body.memberId]; }
    else delete t.daily.absent[body.memberId];
    this.save();
    return { ok: true };
  }

  setKeyPoints({ body }) {
    const { t } = this.ctx();
    t.daily.keyPoints = String(body.text ?? '');
    this.save();
    return { ok: true };
  }

  // Import du classeur Excel « Tour de table » rempli par l'équipe (MEP-20 à MEP-24).
  // Sans « apply=1 », renvoie seulement l'aperçu de ce qui serait mis à jour.
  importTourDeTable({ body, query }) {
    if (!Buffer.isBuffer(body) || !body.length) throw bad('Fichier Excel manquant.');
    let entries;
    try { entries = TDT.parseTourDeTable(body); } catch (e) { throw bad('Fichier non reconnu : ' + e.message + '.'); }
    const { t } = this.ctx();
    const today = L.dateStr(new Date());
    const plan = TDT.planImport(t, entries, today);
    if (query.get('apply') !== '1') return { today, ...plan };
    const n = TDT.applyImport(t, plan, query.get('addUnknown') === '1');
    this.save();
    return { ok: true, imported: n };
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

  // Libellé d'un ticket Jira (pour l'afficher dès la saisie de sa clé).
  async jiraIssue({ query }) {
    const { c } = this.ctx();
    const key = this.objectiveKey(query.get('key'));
    if (!key) throw bad('Clé Jira manquante.');
    try { return { key, ...(await this.credentials(c.id).issueInfo(key)) }; } catch (e) { throw e instanceof HttpError ? e : bad(`Ticket ${key} introuvable dans Jira (${e.message}).`); }
  }

  // Libellé et type du ticket, ou {} si Jira ne répond pas : le rattachement reste enregistré.
  async objectiveTicket(c, key) {
    if (!key) return {};
    try { return await this.credentials(c.id).issueInfo(key); } catch (e) { return {}; }
  }

  async createObjective({ body }) {
    const { c, t } = this.ctx();
    const jiraKey = this.objectiveKey(body.jiraKey), ticket = await this.objectiveTicket(c, jiraKey);
    const title = trim(body.title), dueDate = trim(body.dueDate), weather = body.weather || 'soleil';
    if (!title) throw bad("Le libellé de l'objectif est obligatoire.");
    if (!dueDate) throw bad("La date d'échéance est obligatoire.");
    if (!L.validWeather(weather)) throw bad('Météo inconnue.');
    const o = { id: L.newID(), title, weather, initialWeather: weather, dueDate, createdAt: L.nowISO(), history: [], comments: [] };
    if (jiraKey) { o.jiraKey = jiraKey; if (ticket.summary) o.jiraSummary = ticket.summary; if (ticket.type) o.jiraType = ticket.type; }
    if (trim(body.comment)) o.comments.push({ date: L.dateStr(new Date()), text: trim(body.comment), at: L.nowISO() });
    t.objectives = t.objectives || [];
    t.objectives.push(o);
    this.save();
    return o;
  }

  async updateObjective({ params, body }) {
    const { c, t } = this.ctx();
    const o = this.objective(t, params.id);
    if (body.jiraKey !== undefined && o.jiraSprintId && trim(body.jiraKey)) throw bad("L'objectif du sprint Jira ne peut pas être rattaché à un ticket.");
    const now = L.nowISO();
    if (body.title !== undefined && o.jiraSprintId && trim(body.title) !== o.title) throw bad("Le libellé de l'objectif du sprint vient de Jira : modifiez-le dans Jira.");
    if (body.title !== undefined) {
      if (!trim(body.title)) throw bad("Le libellé de l'objectif est obligatoire.");
      o.title = trim(body.title);
    }
    if (body.weather !== undefined) {
      if (!L.validWeather(body.weather)) throw bad('Météo inconnue.');
      if (body.weather !== o.weather) o.history.push({ at: now, field: 'météo', from: o.weather, to: body.weather });
      o.weather = body.weather;
    }
    if (body.achieved !== undefined) {
      // Objectif atteint (date du jour) ou rouvert.
      const was = o.achievedAt || '';
      if (body.achieved) { o.achievedAt = was || L.dateStr(new Date()); delete o.missedAt; }
      else delete o.achievedAt;
      if ((o.achievedAt || '') !== was) o.history.push({ at: now, field: 'atteint', from: was, to: o.achievedAt || '' });
    }
    if (body.missed !== undefined) {
      // Objectif non atteint (date du jour) ou rouvert ; exclusif avec « atteint ».
      const was = o.missedAt || '';
      if (body.missed) { o.missedAt = was || L.dateStr(new Date()); if (o.achievedAt) { o.history.push({ at: now, field: 'atteint', from: o.achievedAt, to: '' }); delete o.achievedAt; } }
      else delete o.missedAt;
      if ((o.missedAt || '') !== was) o.history.push({ at: now, field: 'non atteint', from: was, to: o.missedAt || '' });
    }
    if (body.comment !== undefined) {
      // Un commentaire par jour : celui du jour est créé, remplacé, ou retiré s'il est vidé.
      const today = L.dateStr(new Date()), text = trim(body.comment);
      o.comments = (o.comments || []).filter(c => c.date !== today);
      if (text) o.comments.push({ date: today, text, at: now });
    }
    if (body.jiraKey !== undefined) {
      const k = this.objectiveKey(body.jiraKey);
      if (k !== (o.jiraKey || '')) o.history.push({ at: now, field: 'ticket Jira', from: o.jiraKey || '', to: k });
      if (k) { const ti = await this.objectiveTicket(c, k); o.jiraKey = k; o.jiraSummary = ti.summary || ''; o.jiraType = ti.type || ''; } else { delete o.jiraKey; delete o.jiraSummary; delete o.jiraType; }
    }
    if (body.dueDate !== undefined) {
      if (!trim(body.dueDate)) throw bad("La date d'échéance est obligatoire.");
      if (trim(body.dueDate) !== o.dueDate) o.history.push({ at: now, field: 'échéance', from: o.dueDate, to: trim(body.dueDate) });
      o.dueDate = trim(body.dueDate);
      o.dueAuto = false; // échéance choisie à la main : plus recalée sur la fin du sprint Jira
    }
    this.save();
    return o;
  }

  // Import d'objectifs lus dans un « PDF des objectifs » (OBJ-12). Sans « apply=1 », renvoie l'aperçu.
  importObjectives({ body, query }) {
    const { t } = this.ctx();
    if (!Array.isArray(body.objectives) || !body.objectives.length) throw bad('Aucun objectif dans ce PDF.');
    const plan = OBJ.planObjectives(t, body.objectives);
    if (query.get('apply') !== '1') return { source: body.source || {}, ...plan };
    const n = OBJ.applyObjectives(t, plan);
    this.save();
    return { ok: true, imported: n };
  }

  deleteObjective({ params }) {
    const { t } = this.ctx();
    if (this.objective(t, params.id).jiraSprintId) throw bad("L'objectif du sprint vient de Jira : il ne peut pas être supprimé ici (modifiez-le dans Jira).");
    t.objectives = t.objectives.filter(o => o.id !== params.id);
    this.save();
    return { ok: true };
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

  createAction({ body }) {
    const { t } = this.ctx();
    const a = SUI.createAction(body, L.dateStr(new Date()));
    (t.actions = t.actions || []).push(a);
    this.save();
    return a;
  }

  updateAction({ params, body }) {
    const { t } = this.ctx();
    const a = SUI.updateAction(this.actionItem(t, params.id), body, L.dateStr(new Date()));
    this.save();
    return a;
  }

  // Crée dans Jira le ticket d'une action ouverte et l'y rattache. Action explicite du Scrum Master (jamais automatique).
  async createActionTicket({ params }) {
    const { c, t } = this.ctx();
    const a = this.actionItem(t, params.id);
    if (a.key) throw bad(`Cette action est déjà rattachée au ticket ${a.key}.`);
    if (a.status !== 'open') throw bad('Rouvrez l\'action avant de créer un ticket.');
    if (c.archived) throw bad('Ce client est archivé : aucun ticket ne peut être créé.');
    const j = this.credentials(c.id);
    let state = {}, key;
    try {
      const project = trim(t.actionProject) || await j.boardProject(t.boardId);
      if (!project) throw bad('Indiquez le projet Jira des actions dans les Paramètres (Halo n\'a pas pu le déduire du board).');
      key = await j.createIssue({ project, type: trim(t.actionIssueType) || 'Task', ...SUI.ticketRequest(a, { teamName: t.boardName }) }, AbortSignal.timeout(30000));
      try { state = await j.issueState(key, AbortSignal.timeout(10000)); } catch (e) { /* le ticket existe : son libellé sera relu à la prochaine synchronisation */ }
    } catch (e) { throw e instanceof HttpError ? e : bad(e.message); }
    const t2 = team(this.st.client(c.id), t.id), a2 = t2 && (t2.actions || []).find(x => x.id === a.id);
    if (!a2) throw bad(`Le ticket ${key} a été créé, mais l'action a disparu pendant l'opération.`);
    SUI.linkTicket(a2, key, state);
    this.save();
    return a2;
  }

  // Réglages Jira des actions de l'équipe active : projet des tickets créés et type de ticket (vide = valeurs par défaut).
  setActionJira({ body }) {
    const { t } = this.ctx();
    if (body.project !== undefined) {
      const p = trim(body.project).toUpperCase();
      if (p && !/^[A-Z][A-Z0-9_]*$/.test(p)) throw bad('Clé de projet invalide : indiquez par exemple PAY.');
      t.actionProject = p;
    }
    if (body.type !== undefined) {
      const ty = trim(body.type);
      if (ty.length > 60) throw bad('Type de ticket trop long.');
      t.actionIssueType = ty;
    }
    this.save();
    return { ok: true, project: t.actionProject || '', type: t.actionIssueType || '' };
  }

  deleteAction({ params }) {
    const { t } = this.ctx();
    this.actionItem(t, params.id);
    t.actions = t.actions.filter(a => a.id !== params.id);
    this.save();
    return { ok: true };
  }

  async createImpediment({ body }) {
    const { c, t } = this.ctx();
    const x = SUI.createImpediment({ sprintId: t.sprint && t.sprint.id, sprintName: t.sprint && t.sprint.name, ...body }, L.dateStr(new Date()));
    await this.impedimentTicket(c, x);
    (t.impediments = t.impediments || []).push(x);
    this.save();
    return x;
  }

  // Libellé et type du ticket rattaché (lus dans Jira, laissés vides si Jira ne répond pas).
  async impedimentTicket(c, x) {
    const ti = x.key ? await this.objectiveTicket(c, x.key) : {};
    if (ti.summary) x.jiraSummary = ti.summary; else delete x.jiraSummary;
    if (ti.type) x.jiraType = ti.type; else delete x.jiraType;
  }

  async updateImpediment({ params, body }) {
    const { c, t } = this.ctx();
    const x = this.impedimentItem(t, params.id), was = x.key;
    SUI.updateImpediment(x, body, L.dateStr(new Date()));
    if (x.key !== was) await this.impedimentTicket(c, x);
    this.save();
    return x;
  }

  deleteImpediment({ params }) {
    const { t } = this.ctx();
    this.impedimentItem(t, params.id);
    t.impediments = t.impediments.filter(x => x.id !== params.id);
    this.save();
    return { ok: true };
  }

  // ---------- animation de rétrospective : déroulés, séances, post-its ----------

  retroTemplates() {
    const { t } = this.ctx();
    return { builtin: RET.builtinView(), custom: t.retroTemplates || [] };
  }

  retroTemplate(t, id) {
    const x = (t.retroTemplates || []).find(y => y.id === id);
    if (!x) throw notFound('Déroulé introuvable.');
    return x;
  }

  createRetroTemplate({ body }) {
    const { t } = this.ctx();
    const tpl = RET.createTemplate(body);
    (t.retroTemplates = t.retroTemplates || []).push(tpl);
    this.save();
    return tpl;
  }

  updateRetroTemplate({ params, body }) {
    const { t } = this.ctx();
    const tpl = RET.updateTemplate(this.retroTemplate(t, params.id), body);
    this.save();
    return tpl;
  }

  deleteRetroTemplate({ params }) {
    const { t } = this.ctx();
    this.retroTemplate(t, params.id);
    t.retroTemplates = t.retroTemplates.filter(x => x.id !== params.id);
    this.save();
    return { ok: true };
  }

  // Catalogue des ateliers, avec l'usage qu'en a fait l'équipe (séance la plus récente).
  retroFormats() {
    const { t } = this.ctx();
    const usage = RF.formatUsage(t.retroSessions || []);
    return { formats: RET.builtinView().map(v => ({ id: v.id, name: v.name, category: v.category, theme: v.theme, description: v.description, tags: v.tags, minutes: v.minutes, columns: v.columns, scene: v.scene,
      usage: usage[v.id] ? { sprintId: usage[v.id].sprintId, sprintName: usage[v.id].sprintName, count: usage[v.id].count } : null })) };
  }

  // Atelier conseillé selon le sprint ({} sans suggestion).
  retroSuggest({ body }) {
    const { t } = this.ctx();
    const n = v => Math.max(0, Number(v) || 0);
    const signals = { hasData: !!body.hasData, stormDays: n(body.stormDays), openImpediments: n(body.openImpediments), goalMissed: typeof body.goalMissed === 'boolean' ? body.goalMissed : null };
    return RF.suggestFormat({ signals, usage: RF.formatUsage(t.retroSessions || []) }) || {};
  }

  // Pool de questions de l’icebreaker : intégrées + personnalisées de l'équipe, avec l'état « masquée ».
  retroQuestions() {
    const { t } = this.ctx();
    return { categories: RQ.CATEGORIES, questions: RQ.allQuestions(t) };
  }

  createRetroQuestion({ body }) {
    const { t } = this.ctx();
    const q = RQ.addCustom(t, body);
    this.save();
    return q;
  }

  updateRetroQuestion({ params, body }) {
    const { t } = this.ctx();
    RQ.setHidden(t, params.id, !!body.hidden);
    this.save();
    return { ok: true };
  }

  deleteRetroQuestion({ params }) {
    const { t } = this.ctx();
    if (!RQ.removeCustom(t, params.id)) throw notFound('Question personnalisée introuvable.');
    this.save();
    return { ok: true };
  }

  // Thèmes courants de l'équipe (catalogue à proposer pour nommer les groupes de post-its) : intégrés + personnalisés, avec l'état « masqué ».
  retroThemes() {
    const { t } = this.ctx();
    return { themes: RT.allThemes(t) };
  }

  createRetroTheme({ body }) {
    const { t } = this.ctx();
    const th = RT.addCustom(t, body);
    this.save();
    return th;
  }

  updateRetroTheme({ params, body }) {
    const { t } = this.ctx();
    RT.setHidden(t, params.id, !!body.hidden);
    this.save();
    return { ok: true };
  }

  deleteRetroTheme({ params }) {
    const { t } = this.ctx();
    if (!RT.removeCustom(t, params.id)) throw notFound('Thème personnalisé introuvable.');
    this.save();
    return { ok: true };
  }

  // Thèmes d'une séance : noms donnés aux groupes de post-its d'une collecte.
  createSessionTheme({ params, body }) {
    const { t } = this.ctx();
    const th = RG.addTheme(this.retroSession(t, params.id), body);
    this.save();
    return th;
  }

  renameSessionTheme({ params, body }) {
    const { t } = this.ctx();
    const th = RG.renameTheme(this.retroSession(t, params.id), params.tid, body.name);
    if (!th) throw notFound('Thème introuvable.');
    this.save();
    return th;
  }

  deleteSessionTheme({ params }) {
    const { t } = this.ctx();
    if (!RG.removeTheme(this.retroSession(t, params.id), params.tid)) throw notFound('Thème introuvable.');
    this.save();
    return { ok: true };
  }

  pruneSessionThemes({ params }) {
    const { t } = this.ctx();
    const removed = RG.pruneEmptyThemes(this.retroSession(t, params.id));
    if (removed) this.save();
    return { removed };
  }

  // Nom proposé pour un thème : d'après le texte de ses post-its et les thèmes courants visibles de l'équipe ; {} s'il n'y a rien à proposer.
  suggestSessionTheme({ params }) {
    const { t } = this.ctx();
    const s = this.retroSession(t, params.id);
    if (!Object.values(s.themes || {}).some(list => list.some(x => x.id === params.tid))) throw notFound('Thème introuvable.');
    const texts = s.notes.filter(n => n.theme === params.tid).map(n => n.text);
    return RT.suggestName(texts, RT.allThemes(t).filter(x => !x.hidden)) || {};
  }

  // Tire une question du pool (sans répéter celles des dernières séances) et la garde dans l'historique de la séance.
  drawRetroQuestion({ params, body }) {
    const { t } = this.ctx();
    const s = this.retroSession(t, params.id);
    const categories = Array.isArray(body.categories) ? body.categories.filter(c => typeof c === 'string') : [];
    const r = RQ.pickQuestion({ questions: RQ.allQuestions(t), categories, recent: RQ.recentAskedIds(t.retroSessions || []) });
    if (!r) throw notFound('Aucune question disponible.');
    RET.recordAsked(s, r.question);
    this.save();
    return r;
  }

  updateRetroCheckin({ params, body }) {
    const { t } = this.ctx();
    const checkin = RET.setCheckin(this.retroSession(t, params.id), body);
    this.save();
    return { checkin };
  }

  updateRetroRoti({ params, body }) {
    const { t } = this.ctx();
    const roster = (t.members || []).filter(m => m.active !== false).map(m => m.name);
    const s = this.retroSession(t, params.id);
    const roti = RET.setRoti(s, body, roster);
    this.save();
    return { roti };
  }

  // Séances de l'équipe, les plus récentes d'abord ; `sprintId` limite à un sprint.
  retroSessions({ query }) {
    const { t } = this.ctx();
    const sid = Number(query.get('sprintId')) || 0;
    return (t.retroSessions || []).filter(s => !sid || s.sprintId === sid).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  }

  retroSession(t, id) {
    const x = (t.retroSessions || []).find(y => y.id === id);
    if (!x) throw notFound('Séance de rétrospective introuvable.');
    return x;
  }

  createRetroSession({ body }) {
    const { t } = this.ctx();
    const src = body.templateId ? RET.findTemplate(t.retroTemplates, body.templateId) : { name: 'Déroulé libre', steps: body.steps };
    if (!src) throw notFound('Déroulé introuvable.');
    const s = RET.createSession(body, src);
    (t.retroSessions = t.retroSessions || []).push(s);
    this.save();
    return s;
  }

  updateRetroSession({ params, body }) {
    const { t } = this.ctx();
    const s = RET.updateSession(this.retroSession(t, params.id), body);
    this.save();
    return s;
  }

  async deleteRetroSession({ params }) {
    const { t } = this.ctx();
    this.retroSession(t, params.id);
    await this.live.closeIfSession(params.id);
    t.retroSessions = t.retroSessions.filter(x => x.id !== params.id);
    this.save();
    return { ok: true };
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

  dailyLiveStatus() { return this.dailyLiveView(this.ctx().t); }

  async dailyLiveOpen({ body }) {
    const { c, t } = this.ctx();
    await this.live.openDaily(c.id, t, { tunnel: body.tunnel !== false });
    return this.dailyLiveView(t);
  }

  dailyLiveRelease({ body }) {
    const { t } = this.ctx();
    V.releaseParticipant(t.daily, trim(body.name));
    this.save();
    return this.dailyLiveView(t);
  }

  async dailyLiveClose() {
    const { t } = this.ctx();
    if (this.live.isDailyOpen(t.id)) await this.live.close();
    else { V.closeLive(t.daily); this.save(); }
    return this.dailyLiveView(t);
  }

  // Ce que le navigateur du SM relit pendant la séance : ce que les participants ont ajouté (post-its, météo, ROTI).
  liveData({ params }) {
    const s = this.retroSession(this.ctx().t, params.id);
    // hidden : post-its de participants pas encore révélés (le SM les voit masqués, comme l'équipe).
    const l = V.ensureLive(s), open = this.live.isOpen(s.id);
    const hidden = open ? s.notes.filter(n => l.owners[n.id] && !l.revealed[n.stepId]).map(n => n.id) : [];
    return { notes: s.notes, hidden, checkins: s.checkins || {}, roti: s.roti || {}, themes: s.themes || {} };
  }

  liveStatus({ params }) { return this.liveView(this.retroSession(this.ctx().t, params.id)); }

  async liveOpen({ params, body }) {
    const { c, t } = this.ctx();
    const s = this.retroSession(t, params.id);
    await this.live.open(c.id, t, s, { tunnel: body.tunnel !== false });
    return this.liveView(s);
  }

  async liveClose({ params }) {
    const s = this.retroSession(this.ctx().t, params.id);
    if (this.live.isOpen(s.id)) await this.live.close();
    else { V.closeLive(s); this.save(); }
    return this.liveView(s);
  }

  liveRelease({ params, body }) {
    const s = this.retroSession(this.ctx().t, params.id);
    V.releaseParticipant(s, trim(body.name));
    this.save();
    return this.liveView(s);
  }

  liveStep({ params, body }) {
    const s = this.retroSession(this.ctx().t, params.id);
    V.setLiveStep(s, trim(body.stepId), body.shown);
    this.save();
    return this.liveView(s);
  }

  liveReveal({ params, body }) {
    const s = this.retroSession(this.ctx().t, params.id);
    V.setRevealed(s, trim(body.stepId), !!body.revealed);
    this.save();
    return this.liveView(s);
  }

  liveVote({ params, body }) {
    const s = this.retroSession(this.ctx().t, params.id);
    V.setVoteOpen(s, trim(body.stepId), !!body.open);
    this.save();
    return this.liveView(s);
  }

  createRetroNote({ params, body }) {
    const { t } = this.ctx();
    const n = RET.addNote(this.retroSession(t, params.id), body);
    this.save();
    return n;
  }

  updateRetroNote({ params, body }) {
    const { t } = this.ctx();
    const n = RET.updateNote(this.retroSession(t, params.id), params.nid, body);
    if (!n) throw notFound('Post-it introuvable.');
    this.save();
    return n;
  }

  deleteRetroNote({ params }) {
    const { t } = this.ctx();
    if (!RET.removeNote(this.retroSession(t, params.id), params.nid)) throw notFound('Post-it introuvable.');
    this.save();
    return { ok: true };
  }

  // ---------- supports de rétrospective (pages à blocs libres) ----------

  // Liste légère (sans les pages, qui peuvent porter des images) ; `sprintId` limite à un sprint.
  retroDecks({ query }) {
    const { t } = this.ctx();
    const sid = Number(query.get('sprintId')) || 0;
    return (t.retroDecks || []).filter(d => !sid || d.sprintId === sid).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1)).map(SUP.summary);
  }

  retroDeck(t, id) {
    const x = (t.retroDecks || []).find(y => y.id === id);
    if (!x) throw notFound('Support introuvable.');
    return x;
  }

  createRetroDeck({ body }) {
    const { t } = this.ctx();
    const d = SUP.createDeck(body);
    (t.retroDecks = t.retroDecks || []).push(d);
    this.save();
    return d;
  }

  updateRetroDeck({ params, body }) {
    const { t } = this.ctx();
    const d = SUP.updateDeck(this.retroDeck(t, params.id), body);
    this.save();
    return SUP.summary(d);
  }

  deleteRetroDeck({ params }) {
    const { t } = this.ctx();
    this.retroDeck(t, params.id);
    t.retroDecks = t.retroDecks.filter(x => x.id !== params.id);
    this.save();
    return { ok: true };
  }

  addRetroPage({ params, body }) {
    const { t } = this.ctx();
    const p = SUP.addPage(this.retroDeck(t, params.id), body);
    this.save();
    return p;
  }

  saveRetroPage({ params, body }) {
    const { t } = this.ctx();
    const p = SUP.savePage(this.retroDeck(t, params.id), params.pid, body);
    if (!p) throw notFound('Page introuvable.');
    this.save();
    return p;
  }

  deleteRetroPage({ params }) {
    const { t } = this.ctx();
    if (!SUP.removePage(this.retroDeck(t, params.id), params.pid)) throw notFound('Page introuvable.');
    this.save();
    return { ok: true };
  }

  // ---------- photo du jour ----------

  async takePhoto({ body }) {
    const now = new Date();
    if (L.isWeekend(now)) throw bad('Les photos se prennent du lundi au vendredi.');
    let { c, t } = this.ctx();
    if (photoOn(t, L.dateStr(now)) >= 0 && !body.replace) throw new HttpError(409, "Une photo du jour existe déjà pour aujourd'hui.");
    // Synchronisation Jira préalable, limitée à 10 secondes (PHO-14).
    let warning = '';
    if (!c.archived) {
      try { await this.runSync(AbortSignal.timeout(10000)); } catch (e) { warning = 'Synchronisation Jira impossible au moment de la photo'; }
    }
    ({ c, t } = this.ctx());
    const i = photoOn(t, L.dateStr(now));
    if (i >= 0) t.photos[i].replaced = true;
    if (warning && !L.isZeroTime(t.lastSync)) {
      const d = new Date(t.lastSync);
      warning += ` : données Jira du ${d.toLocaleDateString('fr-FR')} à ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}.`;
    } else if (warning) warning += '.';
    const p = L.buildPhoto(c, t, now, warning);
    t.photos = t.photos || [];
    t.photos.push(p);
    this.save();
    await this.live.closeIfDaily(t.id);   // la photo signe la fin du daily : le lien de la météo du matin se ferme (oubli du SM)
    return p;
  }

  photos({ query }) {
    const c = this.activeClient();
    const t = c && team(c, c.activeTeam);
    if (!t) return [];
    const id = query.get('id');
    // Les photos prises avant l'exclusion des sous-tâches peuvent en contenir : elles sont retirées à l'affichage
    // (l'export de sauvegarde garde les données brutes).
    return (t.photos || []).filter(p => !p.replaced && (!id || p.id === id)).sort((a, b) => (a.date < b.date ? -1 : 1))
      .map(p => ({ ...p, subjects: (p.subjects || []).filter(s => !L.isSubtaskType(s.jiraType)) }));
  }

  // Tendances sur les derniers sprints photographiés (météo, terminés, vélocité, brouillard/orage, impediments, ROTI).
  tendances({ query }) {
    const { t } = this.ctx();
    const n = Number(query.get('limit'));
    return TEN.trends(t, Number.isInteger(n) && n > 0 ? Math.min(n, 30) : 10);
  }

  // Tickets enregistrés pour un sprint donné (rétrospective d'un sprint sans photo) : ceux que la synchronisation a
  // rattachés à ce sprint, avec leur état à la dernière synchronisation, et sa vélocité si elle est connue.
  sprintSubjects({ query }) {
    const { t } = this.ctx();
    const id = Number(query.get('id'));
    if (!id) throw bad('Sprint inconnu.');
    const subjects = (t.subjects || [])
      .filter(s => (s.sprintIds || []).includes(id) && s.status !== 'archive' && L.shownType(s, t) && !L.isSubtaskType(s.jiraType))
      .sort((a, b) => (a.rank ?? 1e9) - (b.rank ?? 1e9))
      .map(s => ({ id: s.id, jiraKey: s.jiraKey || '', jiraType: s.jiraType || '', jiraUrl: s.jiraUrl || '', title: s.title, jiraStatus: s.jiraStatus || '',
        points: s.jiraPoints ?? null, done: L.isDone(s), closedAt: (s.jiraDone && s.jiraClosedAt) || s.closedAt || '',
        epic: s.jiraEpic ? { key: s.jiraEpic.key, summary: s.jiraEpic.summary || '' } : null }));
    const v = (t.sprintVelocities || {})[id];
    // Équipe Kanban : cycle time de la période (rétrospective).
    const today = L.dateStr(new Date()), period = id < 0 && t.kanban ? KB.periodById(t.kanban, id, today) : null;
    return { subjects, points: v == null ? null : v, cycle: period ? L.periodCycle(t, period, today) : null };
  }

  // ---------- export (sauvegarde du Scrum Master) ----------

  exportJSON({ res }) {
    const { c, t } = this.ctx();
    this.json(res, 200, { client: c.name, jiraUrl: c.jiraUrl, equipe: t },
      { 'Content-Disposition': 'attachment; filename="meteo-equipe-historique.json"' });
  }

  exportCSV({ res }) {
    const { t } = this.ctx();
    const esc = v => { const s = String(v ?? ''); return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const rows = [['date', 'sprint', 'type', 'nom', 'cle_jira', 'meteo', 'objectif_du_jour', 'date_cible', 'date_cible_initiale', 'revisions', 'alertes_ouvertes']];
    for (const p of t.photos || []) {
      if (p.replaced) continue;
      for (const s of p.subjects || []) {
        rows.push([p.date, p.sprintName, 'sujet', s.title, s.jiraKey, s.weather, s.dailyObjective, s.targetDate,
          s.initialTargetDate, s.revisionCount, (s.openAlerts || []).join(' | ')]);
      }
      for (const [name, w] of Object.entries(p.personal || {})) rows.push([p.date, p.sprintName, 'membre', name, '', w, '', '', '', '', '']);
      if (p.team && p.team.avg != null) rows.push([p.date, p.sprintName, 'equipe', 'moyenne', '', p.team.avg.toFixed(1), '', '', '', '', '']);
    }
    res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="meteo-equipe-historique.csv"' });
    res.end('﻿' + rows.map(r => r.map(esc).join(';')).join('\r\n') + '\r\n');
  }
}

// Nombre de tickets (US, bugs, enablers) de chaque epic à la première photo du sprint affiché qui le mentionne :
// sert à montrer l'évolution du périmètre depuis le début du sprint.
function epicScopeStart(t) {
  const out = {};
  const ps = (t.photos || []).filter(p => !p.replaced && t.sprint && p.sprintId === t.sprint.id).sort((a, b) => (a.date < b.date ? -1 : 1));
  for (const p of ps) for (const [k, e] of Object.entries(p.epicProgress || {})) if (!(k in out) && e.total) out[k] = e.total;
  return out;
}

function photoOn(t, date) { return (t.photos || []).findIndex(p => p.date === date && !p.replaced); }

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
