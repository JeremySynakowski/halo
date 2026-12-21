'use strict';
// Routeur « configuration » : postes et synchronisation, clients, Jira, paramètres, mot de passe, connexion, export/import, état et arrêt.
// Les gestionnaires sont appelés avec `this` = l'App (voir docs/structure-api.md).

const { protect } = require('../secret');
const { team, cleanTodo } = require('../store');
const L = require('../logic');
const TDT = require('../tourdetable');
const SIG = require('../signaux');
const KB = require('../kanban');
const { HttpError, bad, notFound, trim, hashPassword, jiraName, tokenHint, epicScopeStart, photoOn } = require('../api-commun');
let APP_VERSION = '';
try { APP_VERSION = require('../../package.json').version || ''; } catch (e) { /* package.json absent : pas de version affichée */ }

function status({ req }) {
  const required = this.authRequired();
  return { passwordEnabled: required, authenticated: !required || this.validSession(req), recovery: this.st.recovery || null, readOnly: this.st.readOnly || null, warnings: this.st.warnings || [] };
}

function login({ res, body }) {
  if (!this.authRequired()) return { ok: true };
  this.checkPassword(body.password);
  this.json(res, 200, { ok: true }, { 'Set-Cookie': this.newSession() });
}

function logout({ req }) {
  const tok = this.sessionToken(req);
  if (tok) this.sessions.delete(tok);
  return { ok: true };
}

// Active la protection par mot de passe, ou change le mot de passe (le mot de passe actuel est alors exigé).
function setPassword({ res, body }) {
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

function disablePassword({ body }) {
  if (!this.authRequired()) return { ok: true };
  this.checkPassword(body.current);
  Object.assign(this.st.d, { passwordEnabled: false, passwordHash: '', passwordSalt: '' });
  this.sessions.clear();
  this.save();
  return { ok: true };
}

function state() {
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

async function createClient({ body }) {
  const name = trim(body.name), jiraUrl = trim(body.jiraUrl), email = trim(body.email), token = trim(body.token);
  if (!name || !jiraUrl || !email || !token) throw bad('Nom du client, URL Jira, adresse email et jeton sont obligatoires.');
  if (!jiraUrl.startsWith('https://') && !jiraUrl.startsWith('http://127.0.0.1:')) throw bad("L'URL Jira doit commencer par https://");
  let who;
  try { who = await this.jiraFactory(jiraUrl, email, token).myself(); } catch (e) { throw bad('Test de connexion échoué : ' + e.message); }
  const c = { id: L.newID(), name, jiraUrl: jiraUrl.replace(/\/+$/, ''), email, tokenEnc: protect(token), tokenHint: tokenHint(token),
    tokenExpiry: trim(body.tokenExpiry), userName: jiraName(who), archived: false, activeTeam: '', teams: [] };
  this.tokens.set(c.id, token);
  this.st.d.clients.push(c);
  this.st.d.activeClient = c.id;
  this.save();
  return { id: c.id, connectedAs: who };
}

async function updateClient({ params, body }) {
  const c = this.st.client(params.id);
  if (!c) throw notFound('Profil client introuvable.');
  const url = trim(body.jiraUrl) ? trim(body.jiraUrl).replace(/\/+$/, '') : c.jiraUrl;
  const email = trim(body.email) || c.email;
  const credsChanged = !!trim(body.token) || url !== c.jiraUrl || email !== c.email;
  let enc, hint, tok, userName = '';
  if (credsChanged) {
    tok = trim(body.token) || this.credentials(params.id).token;
    try { userName = jiraName(await this.jiraFactory(url, email, tok).myself()); } catch (e) {
      throw bad('Nouveaux identifiants refusés, les anciens sont conservés : ' + e.message);
    }
    enc = protect(tok);
    hint = tokenHint(tok);
  }
  if (trim(body.name)) c.name = trim(body.name);
  c.tokenExpiry = trim(body.tokenExpiry);
  if (body.pointsField !== undefined) {
    const pf = trim(body.pointsField);
    if (pf && !/^customfield_\d{1,9}$/.test(pf)) throw bad('Champ de story points invalide.');
    if (pf !== (c.pointsField || '')) { for (const t of c.teams) for (const k of ['sprintVelocities', 'velocityFinal', 'velocity', 'epicProgress']) delete t[k]; }   // calculés avec un autre champ
    if (pf) c.pointsField = pf; else delete c.pointsField;
  }
  if (credsChanged) {
    Object.assign(c, { jiraUrl: url, email, tokenEnc: enc, tokenHint: hint, userName, archived: false });
    this.tokens.set(c.id, tok);
    for (const t of c.teams) t.lastSyncError = '';
  }
  this.save();
  return this.summarize(c);
}

async function boards({ params }) {
  try { return await this.credentials(params.id).boards(); } catch (e) { throw e instanceof HttpError ? e : bad(e.message); }
}

function activateClient({ params }) {
  if (!this.st.client(params.id)) throw notFound('Profil client introuvable.');
  this.st.d.activeClient = params.id;
  this.save();
  return { ok: true };
}

function archiveClient({ params }) {
  const c = this.st.client(params.id);
  if (!c) throw notFound('Profil client introuvable.');
  Object.assign(c, { archived: true, tokenEnc: '', tokenHint: '' });
  this.tokens.delete(c.id);
  this.save();
  return { ok: true };
}

function deleteClient({ params }) {
  const d = this.st.d;
  d.clients = d.clients.filter(c => c.id !== params.id);
  this.tokens.delete(params.id);
  if (d.activeClient === params.id) d.activeClient = d.clients.length ? d.clients[0].id : '';
  this.save();
  return { ok: true };
}

// Étiquette saisie : sans espace (Jira n'en accepte pas), 255 caractères au plus.
function checkLabel(label) {
  if (/\s/.test(label)) throw bad('L\'étiquette ne doit pas contenir d\'espace (Jira n\'en accepte pas).');
  if (label.length > 255) throw bad('Étiquette trop longue (255 caractères au plus).');
}

function addTeam({ params, body }) {
  const c = this.st.client(params.id);
  if (!c) throw notFound('Profil client introuvable.');
  const boardId = Number(body.boardId) || 0;
  if (!boardId) throw bad('Choisissez un board.');
  if (body.label !== undefined && body.label !== null && typeof body.label !== 'string') throw bad('Étiquette invalide.');
  const label = trim(body.label);
  if (label) {
    checkLabel(label);
    const dup = c.teams.find(x => L.sameLabel(x.label, label));
    // Même board, même étiquette : la requête est rejouée (double clic, nouvelle tentative), on renvoie l'équipe existante.
    if (dup && dup.boardId === boardId) {
      c.activeTeam = dup.id;
      this.st.d.activeClient = c.id;
      this.save();
      return this.summarizeTeam(dup);
    }
    if (dup) throw bad(`L'étiquette « ${label} » est déjà utilisée par l'équipe « ${L.teamName(dup)} ».`);
  } else if (body.label !== undefined && body.label !== null && String(body.label).length) throw bad('L\'étiquette ne doit pas être vide.');
  const name = trim(body.name).slice(0, 120);
  let t = label ? null : c.teams.find(x => x.boardId === boardId && !L.teamLabel(x));
  if (!t) {
    t = { id: L.newID(), boardId, boardName: trim(body.boardName), ...(name ? { name } : {}), ...(label ? { label } : {}), selectedSprintId: 0, issueTypes: [], sprint: null,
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

// Nom d'affichage et étiquette d'une équipe, validés avant toute modification. L'étiquette d'une équipe qui en a une ne se retire pas
// (l'équipe suivrait de nouveau tous les tickets du board) ; elle se change, ou se pose sur une équipe qui n'en avait pas.
function teamEdit(c, t, body) {
  for (const k of ['name', 'label']) if (body[k] !== undefined && body[k] !== null && typeof body[k] !== 'string') throw bad(k === 'name' ? 'Nom invalide.' : 'Étiquette invalide.');
  const out = {};
  if (body.name !== undefined) {
    const raw = trim(body.name);
    if (raw.length > 120) throw bad('Nom trop long (120 caractères au plus).');
    const after = L.teamName({ boardName: t.boardName, name: raw });
    const other = c.teams.find(x => x.id !== t.id && L.teamName(x).toLowerCase() === after.toLowerCase());
    if (other && after !== L.teamName(t)) throw bad(`Le nom « ${after} » est déjà celui d'une autre équipe de ce client.`);
    out.name = raw;
  }
  if (body.label !== undefined) {
    const label = trim(body.label), cur = L.teamLabel(t);
    if (!label) { if (cur) throw bad('L\'étiquette d\'une équipe ne peut pas être retirée : elle suivrait de nouveau tous les tickets du board.'); }
    else {
      checkLabel(label);
      const dup = c.teams.find(x => x.id !== t.id && L.sameLabel(x.label, label));
      if (dup) throw bad(`L'étiquette « ${label} » est déjà utilisée par l'équipe « ${L.teamName(dup)} ».`);
      out.label = label;
      out.changed = !L.sameLabel(cur, label);   // seul un autre jeu de tickets invalide le passé calculé
    }
  }
  return out;
}

// Aperçu avant de poser ou changer l'étiquette d'une équipe : sujets du sprint affiché conservés et retirés, tickets ajoutés. Ne modifie rien.
async function previewTeamLabel({ params, body }) {
  const { c, t } = this.ctx(params.id);
  if (!trim(body.label)) throw bad('Saisissez l\'étiquette Jira de l\'équipe.');
  const { label } = teamEdit(c, t, { label: body.label });
  if (!t.sprint) return { label, kept: [], removed: [], added: [], noSprint: true };
  const kanban = KB.clean(t.kanban);
  const scope = kanban ? { board: t.boardId, from: t.sprint.start, to: t.sprint.state === 'closed' ? t.sprint.end : '' } : { sprint: t.sprint.id };
  let survey;
  try { survey = await this.credentials(c.id).labelSurvey(scope, AbortSignal.timeout(30000)); } catch (e) { throw e instanceof HttpError ? e : bad(e.message); }
  return { label, noSprint: false, ...L.previewLabel((t.subjects || []).filter(s => L.inSprint(s, t) && !L.isSubtaskType(s.jiraType)), survey, label) };
}

// Modifie le nom d'affichage et/ou l'étiquette d'une équipe. Poser ou changer l'étiquette invalide ce qui avait été calculé sans filtre
// (vélocités en cache, avancement des epics, débit, anomalies) puis resynchronise l'équipe ; un échec de Jira n'annule pas la modification.
async function updateTeam({ params, body }) {
  const { c, t } = this.ctx(params.id);
  const e = teamEdit(c, t, body);
  if (e.name !== undefined) { if (e.name) t.name = e.name; else delete t.name; }
  if (e.label) t.label = e.label;
  if (e.changed) for (const k of ['sprintVelocities', 'velocityFinal', 'velocity', 'epicProgress', 'throughputDone', 'anomalies']) delete t[k];
  this.save();
  let syncError = '';
  if (e.changed && !c.archived && c.tokenEnc) {
    try { await this.runSync(AbortSignal.timeout(60000), t.id); } catch (err) { syncError = err.message; }
  }
  return { ...this.summarizeTeam(t), resynced: !!e.changed && !syncError, syncError };
}

// Étiquettes les plus fréquentes du sprint actif d'un board (hors celles déjà prises par une équipe du client) : suggestions de création.
async function labelSuggestions({ params, query }) {
  const c = this.st.client(params.id);
  if (!c) throw notFound('Profil client introuvable.');
  const board = Number(query.get('board')) || 0;
  if (!board) throw bad('Choisissez un board.');
  const j = this.credentials(c.id), signal = AbortSignal.timeout(20000);
  try {
    const sprint = await j.activeSprint(board, signal);
    if (!sprint) return [];
    return L.topLabels(await j.labelSurvey({ sprint: sprint.id }, signal), L.knownLabels(c));
  } catch (e) {
    if (e instanceof HttpError) throw e;
    return [];   // suggestions facultatives : board sans sprint, Jira lent ou champ restreint, la saisie libre reste possible
  }
}

// Champs « nombre » de l'instance, pour choisir celui des story points ; `current` : le champ réglé sur le profil.
async function pointsFields({ params }) {
  const c = this.st.client(params.id);
  if (!c) throw notFound('Profil client introuvable.');
  try {
    return { current: c.pointsField || '', fields: await this.credentials(c.id).numberFields(AbortSignal.timeout(20000)) };
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw bad('Champs Jira illisibles : ' + e.message);
  }
}

function setSettings({ body }) {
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

function setIssueTypes({ body }) {
  const { t } = this.ctx();
  t.issueTypes = (body.types || []).map(trim).filter(Boolean);
  this.save();
  return { ok: true };
}

async function sync() {
  return { ok: true, missingMembers: await this.runSync(AbortSignal.timeout(60000)) };
}

// Libellé d'un ticket Jira (pour l'afficher dès la saisie de sa clé).
async function jiraIssue({ query }) {
  const { c } = this.ctx();
  const key = this.objectiveKey(query.get('key'));
  if (!key) throw bad('Clé Jira manquante.');
  try { return { key, ...(await this.credentials(c.id).issueInfo(key)) }; } catch (e) { throw e instanceof HttpError ? e : bad(`Ticket ${key} introuvable dans Jira (${e.message}).`); }
}

// Import du classeur Excel « Tour de table » rempli par l'équipe (MEP-20 à MEP-24).
// Sans « apply=1 », renvoie seulement l'aperçu de ce qui serait mis à jour.
function importTourDeTable({ body, query }) {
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

function exportJSON({ res }) {
  const { c, t } = this.ctx();
  this.json(res, 200, { client: c.name, jiraUrl: c.jiraUrl, equipe: t },
    { 'Content-Disposition': 'attachment; filename="meteo-equipe-historique.json"' });
}

function exportCSV({ res }) {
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

module.exports = { routes: [
  ['GET', '/api/status', status, false],
  ['POST', '/api/login', login, false],
  ['POST', '/api/logout', logout],
  ['PUT', '/api/password', setPassword],
  ['POST', '/api/password/disable', disablePassword],
  ['POST', '/api/quit', function () { setTimeout(() => this.quit(), 200); return { ok: true }; }],
  ['GET', '/api/state', state],
  ['POST', '/api/clients', createClient],
  ['PUT', '/api/clients/{id}', updateClient],
  ['GET', '/api/clients/{id}/boards', boards],
  ['POST', '/api/clients/{id}/activate', activateClient],
  ['POST', '/api/clients/{id}/archive', archiveClient],
  ['DELETE', '/api/clients/{id}', deleteClient],
  ['POST', '/api/clients/{id}/teams', addTeam],
  ['GET', '/api/clients/{id}/labels', labelSuggestions],
  ['GET', '/api/clients/{id}/points-fields', pointsFields],
  ['PUT', '/api/teams/{id}', updateTeam],
  ['POST', '/api/teams/{id}/label-preview', previewTeamLabel],
  ['PUT', '/api/settings', setSettings],
  ['PUT', '/api/issuetypes', setIssueTypes],
  ['POST', '/api/sync', sync],
  ['GET', '/api/jira/issue', jiraIssue],
  ['GET', '/api/postes', function () { return this.synchro.status(); }],
  ['POST', '/api/postes/config', function ({ body }) { return this.synchro.configure(body.folder, body.deviceName); }],
  ['POST', '/api/postes/rename', function ({ body }) { return this.synchro.rename(body.name); }],
  ['POST', '/api/postes/now', function () { return this.synchro.check(true); }],
  ['POST', '/api/postes/resolve', function ({ body }) { return this.synchro.resolve(body.side); }],
  ['POST', '/api/postes/off', function () { return this.synchro.disable(); }],
  ['GET', '/api/postes/copies', function () { return this.synchro.listCopies(); }],
  ['GET', '/api/postes/journal', function ({ query }) { return this.synchro.journal(query.limit); }],
  ['POST', '/api/postes/restore', function ({ body }) { return this.synchro.restore(body.name); }],
  ['POST', '/api/import/tour-de-table', importTourDeTable],
  ['GET', '/api/export.json', exportJSON],
  ['GET', '/api/export.csv', exportCSV],
] };
