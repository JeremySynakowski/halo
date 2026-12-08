'use strict';
// Routeur « rétrospective » : séances, étapes, post-its, thèmes, vote, pilotage en direct, participants, catalogue d'ateliers, questions, supports.
// Les gestionnaires sont appelés avec `this` = l'App (voir docs/structure-api.md).

const RET = require('../retro');
const RQ = require('../retro-questions');
const RF = require('../retro-formats');
const RT = require('../retro-themes');
const RG = require('../retro-groupes');
const SUP = require('../support');
const V = require('../live');
const { notFound, trim } = require('../api-commun');

function retroTemplates() {
  const { t } = this.ctx();
  return { builtin: RET.builtinView(), custom: t.retroTemplates || [] };
}

function createRetroTemplate({ body }) {
  const { t } = this.ctx();
  const tpl = RET.createTemplate(body);
  (t.retroTemplates = t.retroTemplates || []).push(tpl);
  this.save();
  return tpl;
}

function updateRetroTemplate({ params, body }) {
  const { t } = this.ctx();
  const tpl = RET.updateTemplate(this.retroTemplate(t, params.id), body);
  this.save();
  return tpl;
}

function deleteRetroTemplate({ params }) {
  const { t } = this.ctx();
  this.retroTemplate(t, params.id);
  t.retroTemplates = t.retroTemplates.filter(x => x.id !== params.id);
  this.save();
  return { ok: true };
}

// Catalogue des ateliers, avec l'usage qu'en a fait l'équipe (séance la plus récente).
function retroFormats() {
  const { t } = this.ctx();
  const usage = RF.formatUsage(t.retroSessions || []);
  return { formats: RET.builtinView().map(v => ({ id: v.id, name: v.name, category: v.category, theme: v.theme, description: v.description, tags: v.tags, minutes: v.minutes, columns: v.columns, scene: v.scene,
    usage: usage[v.id] ? { sprintId: usage[v.id].sprintId, sprintName: usage[v.id].sprintName, count: usage[v.id].count } : null })) };
}

// Atelier conseillé selon le sprint ({} sans suggestion).
function retroSuggest({ body }) {
  const { t } = this.ctx();
  const n = v => Math.max(0, Number(v) || 0);
  const signals = { hasData: !!body.hasData, stormDays: n(body.stormDays), openImpediments: n(body.openImpediments), goalMissed: typeof body.goalMissed === 'boolean' ? body.goalMissed : null };
  return RF.suggestFormat({ signals, usage: RF.formatUsage(t.retroSessions || []) }) || {};
}

// Pool de questions de l’icebreaker : intégrées + personnalisées de l'équipe, avec l'état « masquée ».
function retroQuestions() {
  const { t } = this.ctx();
  return { categories: RQ.CATEGORIES, questions: RQ.allQuestions(t) };
}

function createRetroQuestion({ body }) {
  const { t } = this.ctx();
  const q = RQ.addCustom(t, body);
  this.save();
  return q;
}

function updateRetroQuestion({ params, body }) {
  const { t } = this.ctx();
  RQ.setHidden(t, params.id, !!body.hidden);
  this.save();
  return { ok: true };
}

function deleteRetroQuestion({ params }) {
  const { t } = this.ctx();
  if (!RQ.removeCustom(t, params.id)) throw notFound('Question personnalisée introuvable.');
  this.save();
  return { ok: true };
}

// Thèmes courants de l'équipe (catalogue à proposer pour nommer les groupes de post-its) : intégrés + personnalisés, avec l'état « masqué ».
function retroThemes() {
  const { t } = this.ctx();
  return { themes: RT.allThemes(t) };
}

function createRetroTheme({ body }) {
  const { t } = this.ctx();
  const th = RT.addCustom(t, body);
  this.save();
  return th;
}

function updateRetroTheme({ params, body }) {
  const { t } = this.ctx();
  RT.setHidden(t, params.id, !!body.hidden);
  this.save();
  return { ok: true };
}

function deleteRetroTheme({ params }) {
  const { t } = this.ctx();
  if (!RT.removeCustom(t, params.id)) throw notFound('Thème personnalisé introuvable.');
  this.save();
  return { ok: true };
}

// Thèmes d'une séance : noms donnés aux groupes de post-its d'une collecte.
function createSessionTheme({ params, body }) {
  const { t } = this.ctx();
  const th = RG.addTheme(this.retroSession(t, params.id), body);
  this.save();
  return th;
}

function pruneSessionThemes({ params }) {
  const { t } = this.ctx();
  const removed = RG.pruneEmptyThemes(this.retroSession(t, params.id));
  if (removed) this.save();
  return { removed };
}

function renameSessionTheme({ params, body }) {
  const { t } = this.ctx();
  const th = RG.renameTheme(this.retroSession(t, params.id), params.tid, body.name);
  if (!th) throw notFound('Thème introuvable.');
  this.save();
  return th;
}

function deleteSessionTheme({ params }) {
  const { t } = this.ctx();
  if (!RG.removeTheme(this.retroSession(t, params.id), params.tid)) throw notFound('Thème introuvable.');
  this.save();
  return { ok: true };
}

// Nom proposé pour un thème : d'après le texte de ses post-its et les thèmes courants visibles de l'équipe ; {} s'il n'y a rien à proposer.
function suggestSessionTheme({ params }) {
  const { t } = this.ctx();
  const s = this.retroSession(t, params.id);
  if (!Object.values(s.themes || {}).some(list => list.some(x => x.id === params.tid))) throw notFound('Thème introuvable.');
  const texts = s.notes.filter(n => n.theme === params.tid).map(n => n.text);
  return RT.suggestName(texts, RT.allThemes(t).filter(x => !x.hidden)) || {};
}

// Tire une question du pool (sans répéter celles des dernières séances) et la garde dans l'historique de la séance.
function drawRetroQuestion({ params, body }) {
  const { t } = this.ctx();
  const s = this.retroSession(t, params.id);
  const categories = Array.isArray(body.categories) ? body.categories.filter(c => typeof c === 'string') : [];
  const r = RQ.pickQuestion({ questions: RQ.allQuestions(t), categories, recent: RQ.recentAskedIds(t.retroSessions || []) });
  if (!r) throw notFound('Aucune question disponible.');
  RET.recordAsked(s, r.question);
  this.save();
  return r;
}

function updateRetroCheckin({ params, body }) {
  const { t } = this.ctx();
  const checkin = RET.setCheckin(this.retroSession(t, params.id), body);
  this.save();
  return { checkin };
}

function updateRetroRoti({ params, body }) {
  const { t } = this.ctx();
  const roster = (t.members || []).filter(m => m.active !== false).map(m => m.name);
  const s = this.retroSession(t, params.id);
  const roti = RET.setRoti(s, body, roster);
  this.save();
  return { roti };
}

// Séances de l'équipe, les plus récentes d'abord ; `sprintId` limite à un sprint.
function retroSessions({ query }) {
  const { t } = this.ctx();
  const sid = Number(query.get('sprintId')) || 0;
  return (t.retroSessions || []).filter(s => !sid || s.sprintId === sid).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

function createRetroSession({ body }) {
  const { t } = this.ctx();
  const src = body.templateId ? RET.findTemplate(t.retroTemplates, body.templateId) : { name: 'Déroulé libre', steps: body.steps };
  if (!src) throw notFound('Déroulé introuvable.');
  const s = RET.createSession(body, src);
  (t.retroSessions = t.retroSessions || []).push(s);
  this.save();
  return s;
}

function updateRetroSession({ params, body }) {
  const { t } = this.ctx();
  const s = RET.updateSession(this.retroSession(t, params.id), body);
  this.save();
  return s;
}

async function deleteRetroSession({ params }) {
  const { t } = this.ctx();
  this.retroSession(t, params.id);
  await this.live.closeIfSession(params.id);
  t.retroSessions = t.retroSessions.filter(x => x.id !== params.id);
  this.save();
  return { ok: true };
}

function createRetroNote({ params, body }) {
  const { t } = this.ctx();
  const n = RET.addNote(this.retroSession(t, params.id), body);
  this.save();
  return n;
}

function updateRetroNote({ params, body }) {
  const { t } = this.ctx();
  const n = RET.updateNote(this.retroSession(t, params.id), params.nid, body);
  if (!n) throw notFound('Post-it introuvable.');
  this.save();
  return n;
}

function deleteRetroNote({ params }) {
  const { t } = this.ctx();
  if (!RET.removeNote(this.retroSession(t, params.id), params.nid)) throw notFound('Post-it introuvable.');
  this.save();
  return { ok: true };
}

function liveStatus({ params }) { return this.liveView(this.retroSession(this.ctx().t, params.id)); }

// Ce que le navigateur du SM relit pendant la séance : ce que les participants ont ajouté (post-its, météo, ROTI).
function liveData({ params }) {
  const s = this.retroSession(this.ctx().t, params.id);
  // hidden : post-its de participants pas encore révélés (le SM les voit masqués, comme l'équipe).
  const l = V.ensureLive(s), open = this.live.isOpen(s.id);
  const hidden = open ? s.notes.filter(n => l.owners[n.id] && !l.revealed[n.stepId]).map(n => n.id) : [];
  return { notes: s.notes, hidden, checkins: s.checkins || {}, roti: s.roti || {}, themes: s.themes || {} };
}

function liveStep({ params, body }) {
  const s = this.retroSession(this.ctx().t, params.id);
  V.setLiveStep(s, trim(body.stepId), body.shown);
  this.save();
  return this.liveView(s);
}

async function liveOpen({ params, body }) {
  const { c, t } = this.ctx();
  const s = this.retroSession(t, params.id);
  await this.live.open(c.id, t, s, { tunnel: body.tunnel !== false });
  return this.liveView(s);
}

async function liveClose({ params }) {
  const s = this.retroSession(this.ctx().t, params.id);
  if (this.live.isOpen(s.id)) await this.live.close();
  else { V.closeLive(s); this.save(); }
  return this.liveView(s);
}

function liveRelease({ params, body }) {
  const s = this.retroSession(this.ctx().t, params.id);
  V.releaseParticipant(s, trim(body.name));
  this.save();
  return this.liveView(s);
}

function liveReveal({ params, body }) {
  const s = this.retroSession(this.ctx().t, params.id);
  V.setRevealed(s, trim(body.stepId), !!body.revealed);
  this.save();
  return this.liveView(s);
}

function liveVote({ params, body }) {
  const s = this.retroSession(this.ctx().t, params.id);
  V.setVoteOpen(s, trim(body.stepId), !!body.open);
  this.save();
  return this.liveView(s);
}

// Liste légère (sans les pages, qui peuvent porter des images) ; `sprintId` limite à un sprint.
function retroDecks({ query }) {
  const { t } = this.ctx();
  const sid = Number(query.get('sprintId')) || 0;
  return (t.retroDecks || []).filter(d => !sid || d.sprintId === sid).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1)).map(SUP.summary);
}

function createRetroDeck({ body }) {
  const { t } = this.ctx();
  const d = SUP.createDeck(body);
  (t.retroDecks = t.retroDecks || []).push(d);
  this.save();
  return d;
}

function updateRetroDeck({ params, body }) {
  const { t } = this.ctx();
  const d = SUP.updateDeck(this.retroDeck(t, params.id), body);
  this.save();
  return SUP.summary(d);
}

function deleteRetroDeck({ params }) {
  const { t } = this.ctx();
  this.retroDeck(t, params.id);
  t.retroDecks = t.retroDecks.filter(x => x.id !== params.id);
  this.save();
  return { ok: true };
}

function addRetroPage({ params, body }) {
  const { t } = this.ctx();
  const p = SUP.addPage(this.retroDeck(t, params.id), body);
  this.save();
  return p;
}

function saveRetroPage({ params, body }) {
  const { t } = this.ctx();
  const p = SUP.savePage(this.retroDeck(t, params.id), params.pid, body);
  if (!p) throw notFound('Page introuvable.');
  this.save();
  return p;
}

function deleteRetroPage({ params }) {
  const { t } = this.ctx();
  if (!SUP.removePage(this.retroDeck(t, params.id), params.pid)) throw notFound('Page introuvable.');
  this.save();
  return { ok: true };
}

module.exports = { routes: [
  ['GET', '/api/retro/templates', retroTemplates],
  ['POST', '/api/retro/templates', createRetroTemplate],
  ['PUT', '/api/retro/templates/{id}', updateRetroTemplate],
  ['DELETE', '/api/retro/templates/{id}', deleteRetroTemplate],
  ['GET', '/api/retro/formats', retroFormats],
  ['POST', '/api/retro/suggest', retroSuggest],
  ['GET', '/api/retro/questions', retroQuestions],
  ['POST', '/api/retro/questions', createRetroQuestion],
  ['PUT', '/api/retro/questions/{id}', updateRetroQuestion],
  ['DELETE', '/api/retro/questions/{id}', deleteRetroQuestion],
  ['GET', '/api/retro/themes', retroThemes],
  ['POST', '/api/retro/themes', createRetroTheme],
  ['PUT', '/api/retro/themes/{id}', updateRetroTheme],
  ['DELETE', '/api/retro/themes/{id}', deleteRetroTheme],
  ['POST', '/api/retro/sessions/{id}/themes', createSessionTheme],
  ['POST', '/api/retro/sessions/{id}/themes/prune', pruneSessionThemes],
  ['PUT', '/api/retro/sessions/{id}/themes/{tid}', renameSessionTheme],
  ['DELETE', '/api/retro/sessions/{id}/themes/{tid}', deleteSessionTheme],
  ['POST', '/api/retro/sessions/{id}/themes/{tid}/suggest', suggestSessionTheme],
  ['POST', '/api/retro/sessions/{id}/draw', drawRetroQuestion],
  ['PUT', '/api/retro/sessions/{id}/checkin', updateRetroCheckin],
  ['PUT', '/api/retro/sessions/{id}/roti', updateRetroRoti],
  ['GET', '/api/retro/sessions', retroSessions],
  ['POST', '/api/retro/sessions', createRetroSession],
  ['PUT', '/api/retro/sessions/{id}', updateRetroSession],
  ['DELETE', '/api/retro/sessions/{id}', deleteRetroSession],
  ['POST', '/api/retro/sessions/{id}/notes', createRetroNote],
  ['PUT', '/api/retro/sessions/{id}/notes/{nid}', updateRetroNote],
  ['DELETE', '/api/retro/sessions/{id}/notes/{nid}', deleteRetroNote],
  ['GET', '/api/retro/sessions/{id}/live', liveStatus],
  ['GET', '/api/retro/sessions/{id}/live/data', liveData],
  ['PUT', '/api/retro/sessions/{id}/live', liveStep],
  ['POST', '/api/retro/sessions/{id}/live/open', liveOpen],
  ['POST', '/api/retro/sessions/{id}/live/close', liveClose],
  ['POST', '/api/retro/sessions/{id}/live/release', liveRelease],
  ['POST', '/api/retro/sessions/{id}/live/reveal', liveReveal],
  ['POST', '/api/retro/sessions/{id}/live/vote', liveVote],
  ['GET', '/api/retro/decks', retroDecks],
  ['POST', '/api/retro/decks', createRetroDeck],
  ['GET', '/api/retro/decks/{id}', function ({ params }) { return this.retroDeck(this.ctx().t, params.id); }],
  ['PUT', '/api/retro/decks/{id}', updateRetroDeck],
  ['DELETE', '/api/retro/decks/{id}', deleteRetroDeck],
  ['POST', '/api/retro/decks/{id}/pages', addRetroPage],
  ['PUT', '/api/retro/decks/{id}/pages/{pid}', saveRetroPage],
  ['DELETE', '/api/retro/decks/{id}/pages/{pid}', deleteRetroPage],
] };
