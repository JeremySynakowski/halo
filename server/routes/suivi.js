'use strict';
// Routeur « suivi quotidien » : sujets, todo, impediments, objectifs, météo du matin (direct), actions, membres, équipes, photos, points clés, signaux et sprints.
// Les gestionnaires sont appelés avec `this` = l'App (voir docs/structure-api.md).

const { team } = require('../store');
const L = require('../logic');
const OBJ = require('../objectifs');
const SUI = require('../suivi');
const SIG = require('../signaux');
const EQ = require('../equipes');
const V = require('../live');
const KB = require('../kanban');
const { HttpError, bad, notFound, trim, photoOn } = require('../api-commun');

function activateTeam({ params }) {
  const c = this.activeClient();
  if (!c || !team(c, params.id)) throw notFound('Équipe introuvable.');
  c.activeTeam = params.id;
  this.save();
  return { ok: true };
}

// Vue d'ensemble des équipes du client actif : l'équipe affichée d'abord, puis par nom.
function teamsOverview() {
  const c = this.activeClient();
  if (!c) throw bad('Aucun profil client actif.');
  const now = new Date();
  const list = (c.teams || []).map(t => ({ ...EQ.overview(t, now), active: t.id === c.activeTeam }));
  list.sort((a, b) => (b.active - a.active) || a.name.localeCompare(b.name, 'fr'));
  return { client: c.name, archived: !!c.archived, syncing: !!this.syncAllRunning, teams: list };
}

// Relit Jira pour chaque équipe du client actif, l'une après l'autre, sans changer l'équipe affichée.
async function syncAllTeams() {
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
      try { await this.runSync(AbortSignal.timeout(60000), id); results.push({ id, name: L.teamName(t), ok: true }); } catch (e) { results.push({ id, name: L.teamName(t), ok: false, error: e.message }); }
    }
  } finally { this.syncAllRunning = false; }
  return { results, ...teamsOverview.call(this) };
}

function deleteTeam({ params }) {
  const c = this.activeClient();
  if (!c) throw notFound('Profil client introuvable.');
  c.teams = c.teams.filter(t => t.id !== params.id);
  if (c.activeTeam === params.id) c.activeTeam = c.teams.length ? c.teams[0].id : '';
  this.save();
  return { ok: true };
}

// Sprints du board, ou périodes d'une équipe Kanban (en cours puis précédentes).
async function sprints() {
  const { c, t } = this.ctx();
  if (KB.clean(t.kanban)) return KB.periods(t.kanban, L.dateStr(new Date()));
  try { return await this.credentials(c.id).sprints(t.boardId); } catch (e) { throw e instanceof HttpError ? e : bad(e.message); }
}

function selectSprint({ body }) {
  const { t } = this.ctx();
  t.selectedSprintId = Number(body.sprintId) || 0;
  this.save();
  return this.summarizeTeam(t);
}

// Suivi Kanban de l'équipe active : { weeks, start } pour l'activer ou changer la cadence, { off: true } pour revenir aux sprints.
function setKanban({ body }) {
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

function addTodo({ body }) {
  const text = trim(body.text).replace(/\s+/g, ' ').slice(0, 300), due = trim(body.due), key = trim(body.key).toUpperCase();
  if (!text) throw bad('Indiquez la tâche à faire.');
  if (due && !/^\d{4}-\d{2}-\d{2}$/.test(due)) throw bad("Échéance invalide.");
  if (key && !/^[A-Z][A-Z0-9_]*-\d+$/.test(key)) throw bad('Ticket Jira : indiquez une clé comme PAY-12, ou laissez vide.');
  const x = { id: L.newID(), text, due, week: !!body.week && !!due, key, done: '', created: L.dateStr(new Date()) };
  this.st.d.todo.items.push(x);
  this.save();
  return x;
}

// Décision sur un rappel automatique : « C'est fait » (aujourd'hui) ou « Plus tard » (jusqu'à demain).
function setTodoAuto({ body }) {
  const id = trim(body.id);
  if (!/^[\w-]+\|[\w:.-]*$/.test(id) || id.length > 120) throw bad('Rappel inconnu.');
  const today = new Date(), tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
  this.st.d.todo.auto[id] = body.what === 'done' ? { done: L.dateStr(today) } : { until: L.dateStr(tomorrow) };
  this.save();
  return { ok: true };
}

function updateTodo({ params, body }) {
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

function deleteTodo({ params }) {
  const n = this.st.d.todo.items.length;
  this.st.d.todo.items = this.st.d.todo.items.filter(y => y.id !== params.id);
  if (this.st.d.todo.items.length === n) throw notFound('Tâche introuvable.');
  this.save();
  return { ok: true };
}

// Seuils des signaux faibles, propres à l'équipe active (0 = ne pas signaler).
function setSignals({ body }) {
  const { t } = this.ctx();
  SIG.setSeuils(t, body);
  this.save();
  return { ok: true, thresholds: SIG.seuils(t) };
}

// Réglages Jira des actions de l'équipe active : projet des tickets créés et type de ticket (vide = valeurs par défaut).
function setActionJira({ body }) {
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

function createSubject({ body }) {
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

function updateSubject({ params, body }) {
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

function reviseSubject({ params, body }) {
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

function addAlert({ params, body }) {
  const { t } = this.ctx();
  const s = this.subject(t, params.id);
  const reason = trim(body.reason), raisedBy = trim(body.raisedBy);
  if (!reason || !raisedBy) throw bad("Le motif et le nom de la personne qui remonte l'alerte sont obligatoires.");
  s.alerts = s.alerts || [];
  s.alerts.push({ id: L.newID(), reason, raisedBy, createdAt: L.nowISO(), resolvedAt: null, resolution: '' });
  this.save();
  return s;
}

function resolveAlert({ params, body }) {
  const { t } = this.ctx();
  const s = this.subject(t, params.id);
  const a = (s.alerts || []).find(x => x.id === params.aid && !x.resolvedAt);
  if (!a) throw notFound('Alerte introuvable ou déjà résolue.');
  a.resolvedAt = L.nowISO();
  a.resolution = trim(body.comment);
  this.save();
  return s;
}

function setSubjectStatus({ params, body }) {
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

function addMember({ body }) {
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

function updateMember({ params, body }) {
  const { t } = this.ctx();
  const m = this.member(t, params.id);
  if (body.name !== undefined && trim(body.name)) m.name = trim(body.name);
  if (body.active !== undefined) m.active = !!body.active;
  this.save();
  return m;
}

function setPersonal({ body }) {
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

function setAbsent({ body }) {
  const { t } = this.ctx();
  this.member(t, body.memberId);
  if (body.absent) { t.daily.absent[body.memberId] = true; delete t.daily.personal[body.memberId]; }
  else delete t.daily.absent[body.memberId];
  this.save();
  return { ok: true };
}

function setKeyPoints({ body }) {
  const { t } = this.ctx();
  t.daily.keyPoints = String(body.text ?? '');
  this.save();
  return { ok: true };
}

async function createObjective({ body }) {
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

// Import d'objectifs lus dans un « PDF des objectifs » (OBJ-12). Sans « apply=1 », renvoie l'aperçu.
function importObjectives({ body, query }) {
  const { t } = this.ctx();
  if (!Array.isArray(body.objectives) || !body.objectives.length) throw bad('Aucun objectif dans ce PDF.');
  const plan = OBJ.planObjectives(t, body.objectives);
  if (query.get('apply') !== '1') return { source: body.source || {}, ...plan };
  const n = OBJ.applyObjectives(t, plan);
  this.save();
  return { ok: true, imported: n };
}

async function updateObjective({ params, body }) {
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

function deleteObjective({ params }) {
  const { t } = this.ctx();
  if (this.objective(t, params.id).jiraSprintId) throw bad("L'objectif du sprint vient de Jira : il ne peut pas être supprimé ici (modifiez-le dans Jira).");
  t.objectives = t.objectives.filter(o => o.id !== params.id);
  this.save();
  return { ok: true };
}

function createAction({ body }) {
  const { t } = this.ctx();
  const a = SUI.createAction(body, L.dateStr(new Date()));
  (t.actions = t.actions || []).push(a);
  this.save();
  return a;
}

function updateAction({ params, body }) {
  const { t } = this.ctx();
  const a = SUI.updateAction(this.actionItem(t, params.id), body, L.dateStr(new Date()));
  this.save();
  return a;
}

// Crée dans Jira le ticket d'une action ouverte et l'y rattache. Action explicite du Scrum Master (jamais automatique).
async function createActionTicket({ params }) {
  const { c, t } = this.ctx();
  const a = this.actionItem(t, params.id);
  if (a.key) throw bad(`Cette action est déjà rattachée au ticket ${a.key}.`);
  if (a.status !== 'open') throw bad('Rouvrez l\'action avant de créer un ticket.');
  if (c.archived) throw bad('Ce client est archivé : aucun ticket ne peut être créé.');
  const j = this.credentials(c.id);
  let state = {}, key;
  try {
    let project = trim(t.actionProject);
    if (!project) {
      // Board d'un seul projet : c'est lui. Board multi-projets (BT et DGEF) : le premier ne suffit plus, le Scrum Master choisit.
      const projects = await j.boardProjects(t.boardId, AbortSignal.timeout(15000));
      if (projects.length > 1) throw bad(`Ce board couvre plusieurs projets Jira (${projects.join(', ')}) : indiquez le projet des actions de l'équipe dans les Paramètres.`);
      project = projects[0] || '';
    }
    if (!project) throw bad('Indiquez le projet Jira des actions dans les Paramètres (Halo n\'a pas pu le déduire du board).');
    key = await j.createIssue({ project, type: trim(t.actionIssueType) || 'Task', ...SUI.ticketRequest(a, { teamName: L.teamName(t), teamLabel: L.teamLabel(t) }) }, AbortSignal.timeout(30000));
    try { state = await j.issueState(key, AbortSignal.timeout(10000)); } catch (e) { /* le ticket existe : son libellé sera relu à la prochaine synchronisation */ }
  } catch (e) { throw e instanceof HttpError ? e : bad(e.message); }
  const t2 = team(this.st.client(c.id), t.id), a2 = t2 && (t2.actions || []).find(x => x.id === a.id);
  if (!a2) throw bad(`Le ticket ${key} a été créé, mais l'action a disparu pendant l'opération.`);
  SUI.linkTicket(a2, key, state);
  this.save();
  return a2;
}

function deleteAction({ params }) {
  const { t } = this.ctx();
  this.actionItem(t, params.id);
  t.actions = t.actions.filter(a => a.id !== params.id);
  this.save();
  return { ok: true };
}

async function createImpediment({ body }) {
  const { c, t } = this.ctx();
  const x = SUI.createImpediment({ sprintId: t.sprint && t.sprint.id, sprintName: t.sprint && t.sprint.name, ...body }, L.dateStr(new Date()));
  await this.impedimentTicket(c, x);
  (t.impediments = t.impediments || []).push(x);
  this.save();
  return x;
}

async function updateImpediment({ params, body }) {
  const { c, t } = this.ctx();
  const x = this.impedimentItem(t, params.id), was = x.key;
  SUI.updateImpediment(x, body, L.dateStr(new Date()));
  if (x.key !== was) await this.impedimentTicket(c, x);
  this.save();
  return x;
}

function deleteImpediment({ params }) {
  const { t } = this.ctx();
  this.impedimentItem(t, params.id);
  t.impediments = t.impediments.filter(x => x.id !== params.id);
  this.save();
  return { ok: true };
}

function dailyLiveStatus() { return this.dailyLiveView(this.ctx().t); }

async function dailyLiveOpen({ body }) {
  const { c, t } = this.ctx();
  await this.live.openDaily(c.id, t, { tunnel: body.tunnel !== false });
  return this.dailyLiveView(t);
}

async function dailyLiveClose() {
  const { t } = this.ctx();
  if (this.live.isDailyOpen(t.id)) await this.live.close();
  else { V.closeLive(t.daily); this.save(); }
  return this.dailyLiveView(t);
}

function dailyLiveRelease({ body }) {
  const { t } = this.ctx();
  V.releaseParticipant(t.daily, trim(body.name));
  this.save();
  return this.dailyLiveView(t);
}

async function takePhoto({ body }) {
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

function photos({ query }) {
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
// Tickets enregistrés pour un sprint donné (rétrospective d'un sprint sans photo) : ceux que la synchronisation a
// rattachés à ce sprint, avec leur état à la dernière synchronisation, et sa vélocité si elle est connue.
function sprintSubjects({ query }) {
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

module.exports = { routes: [
  ['POST', '/api/teams/{id}/activate', activateTeam],
  ['GET', '/api/teams/overview', teamsOverview],
  ['POST', '/api/teams/sync-all', syncAllTeams],
  ['DELETE', '/api/teams/{id}', deleteTeam],
  ['GET', '/api/sprints', sprints],
  ['PUT', '/api/sprint', selectSprint],
  ['PUT', '/api/kanban', setKanban],
  ['POST', '/api/todo', addTodo],
  ['POST', '/api/todo/auto', setTodoAuto],
  ['PUT', '/api/todo/{id}', updateTodo],
  ['DELETE', '/api/todo/{id}', deleteTodo],
  ['PUT', '/api/signals', setSignals],
  ['PUT', '/api/actionjira', setActionJira],
  ['POST', '/api/subjects', createSubject],
  ['PUT', '/api/subjects/{id}', updateSubject],
  ['POST', '/api/subjects/{id}/revise', reviseSubject],
  ['POST', '/api/subjects/{id}/alerts', addAlert],
  ['POST', '/api/subjects/{id}/alerts/{aid}/resolve', resolveAlert],
  ['POST', '/api/subjects/{id}/status', setSubjectStatus],
  ['POST', '/api/members', addMember],
  ['PUT', '/api/members/{id}', updateMember],
  ['POST', '/api/personal', setPersonal],
  ['POST', '/api/absent', setAbsent],
  ['PUT', '/api/keypoints', setKeyPoints],
  ['POST', '/api/objectives', createObjective],
  ['POST', '/api/objectives/import', importObjectives],
  ['PUT', '/api/objectives/{id}', updateObjective],
  ['DELETE', '/api/objectives/{id}', deleteObjective],
  ['POST', '/api/actions', createAction],
  ['PUT', '/api/actions/{id}', updateAction],
  ['POST', '/api/actions/{id}/ticket', createActionTicket],
  ['DELETE', '/api/actions/{id}', deleteAction],
  ['POST', '/api/impediments', createImpediment],
  ['PUT', '/api/impediments/{id}', updateImpediment],
  ['DELETE', '/api/impediments/{id}', deleteImpediment],
  ['GET', '/api/daily/live', dailyLiveStatus],
  ['POST', '/api/daily/live/open', dailyLiveOpen],
  ['POST', '/api/daily/live/close', dailyLiveClose],
  ['POST', '/api/daily/live/release', dailyLiveRelease],
  ['POST', '/api/photo', takePhoto],
  ['GET', '/api/photos', photos],
  ['GET', '/api/sprint-subjects', sprintSubjects],
] };
