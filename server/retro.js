'use strict';
// Animation de rétrospective : déroulés (modèles réutilisables), séances par sprint et post-its collectés en direct.
// Stockés par équipe (t.retroTemplates, t.retroSessions) ; ce module ne contient que les règles, sans accès disque.
//
//  - Étape : { id, kind: 'text' | 'data' | 'postits' | 'actions', title, minutes, text,
//              slide (kind data), columns [{ id, label, emoji }] + vote + votes (kind postits) }
//  - Déroulé (modèle) : { id, name, steps, createdAt }. Les formats prédéfinis (BUILTIN) ne sont pas stockés.
//  - Séance : { id, name, sprintId, sprintName, templateName, steps, notes, createdAt, updatedAt }
//    Elle copie les étapes du déroulé choisi : modifier la séance ne change pas le modèle, et inversement.
//  - Post-it : { id, stepId, col, text, author, votes, actionId, createdAt }

const L = require('./logic');
const { InvalidInput } = require('./suivi');

const trim = v => String(v ?? '').trim();
const bad = msg => new InvalidInput(msg);

const KINDS = ['text', 'data', 'postits', 'actions'];
// Diapos de données du sprint, calculées côté navigateur à partir des photos et de Jira.
const SLIDES = ['goal', 'stats', 'trend', 'journeys', 'unfinished', 'impediments', 'lastActions'];
const MAX_STEPS = 30, MAX_COLUMNS = 6, MAX_NOTES = 500, MAX_MINUTES = 180;

const col = (label, emoji) => ({ id: L.newID(), label, emoji });

// Étape de données ou de texte, pour composer les formats prédéfinis.
const dataStep = (title, slide, minutes) => ({ kind: 'data', title, slide, minutes, text: '' });
const textStep = (title, text, minutes) => ({ kind: 'text', title, text, minutes });
const postitsStep = (title, text, minutes, columns, vote = true) => ({ kind: 'postits', title, text, minutes, columns, vote, votes: 3 });
const actionsStep = (title, text, minutes) => ({ kind: 'actions', title, text, minutes });

const opening = () => [
  textStep('Bienvenue', 'Rappel du cadre : on parle de ce qui s’est passé, pas des personnes. Ce qui est dit ici reste ici.', 3),
  dataStep('Le sprint en chiffres', 'stats', 4),
  dataStep('Les actions de la dernière rétro', 'lastActions', 5),
];
const closing = () => [
  actionsStep('Décider des actions', 'Retenez peu d’actions, concrètes, avec un responsable et une échéance.', 10),
  textStep('Clôture', 'Un mot chacun sur cette rétro : utile, à améliorer ?', 3),
];

// Formats prédéfinis. Les identifiants des colonnes et des étapes sont régénérés à chaque copie (voir instantiate).
const BUILTIN = [
  { id: 'builtin-ssc', name: 'Start / Stop / Continue', description: 'Le classique : ce qu’on commence, arrête et continue.',
    steps: () => [...opening(), postitsStep('Collecte', 'Chacun écrit ses post-its : qu’est-ce qu’on devrait commencer, arrêter, continuer ?', 10,
      [col('Start', '🟢'), col('Stop', '🔴'), col('Continue', '🔵')]), ...closing()] },
  { id: 'builtin-msg', name: 'Mad / Sad / Glad', description: 'Pour dire ce qu’on a ressenti pendant le sprint.',
    steps: () => [...opening(), postitsStep('Collecte', 'Qu’est-ce qui vous a énervé, attristé, réjoui ?', 10,
      [col('Mad', '😠'), col('Sad', '😢'), col('Glad', '😀')]), ...closing()] },
  { id: 'builtin-4l', name: '4L', description: 'Liked, Learned, Lacked, Longed for.',
    steps: () => [...opening(), postitsStep('Collecte', 'Qu’avez-vous aimé, appris, manqué, désiré ?', 10,
      [col('Liked', '❤️'), col('Learned', '💡'), col('Lacked', '🕳️'), col('Longed for', '✨')]), ...closing()] },
  { id: 'builtin-voilier', name: 'Voilier', description: 'Le vent nous pousse, les ancres nous freinent, les rochers nous menacent.',
    steps: () => [...opening(), postitsStep('Collecte', 'Qu’est-ce qui nous fait avancer ? Qu’est-ce qui nous freine ? Quels risques voyez-vous devant ?', 12,
      [col('Vent', '🌬️'), col('Ancres', '⚓'), col('Rochers', '🪨')]), ...closing()] },
  { id: 'builtin-meteo', name: 'Météo', description: 'Au diapason de Halo : soleil, nuages, orages.',
    steps: () => [...opening(), dataStep('La météo de l’équipe', 'trend', 4), dataStep('Sujets passés par le brouillard ou l’orage', 'journeys', 5),
      postitsStep('Collecte', 'Qu’est-ce qui nous a fait du bien, qui a fait de l’ombre, qui a fait de l’orage ?', 10,
        [col('Soleil', '☀️'), col('Nuages', '☁️'), col('Orages', '⛈️')]), ...closing()] },
];

/* ----------------------------- Étapes ----------------------------- */

function cleanColumn(c) {
  const label = trim(c && c.label).slice(0, 40);
  if (!label) throw bad('Chaque colonne doit avoir un titre.');
  return { id: trim(c.id) || L.newID(), label, emoji: trim(c.emoji).slice(0, 8) };
}

// Valide et normalise une liste d'étapes ; les identifiants manquants sont créés.
function cleanSteps(list) {
  if (!Array.isArray(list) || !list.length) throw bad('Un déroulé contient au moins une étape.');
  if (list.length > MAX_STEPS) throw bad(`Un déroulé contient au plus ${MAX_STEPS} étapes.`);
  const seen = new Set();
  return list.map((raw, i) => {
    const kind = trim(raw && raw.kind);
    if (!KINDS.includes(kind)) throw bad(`Étape ${i + 1} : type inconnu.`);
    const title = trim(raw.title).slice(0, 100);
    if (!title) throw bad(`Étape ${i + 1} : le titre est obligatoire.`);
    const minutes = Math.round(Number(raw.minutes) || 0);
    if (minutes < 0 || minutes > MAX_MINUTES) throw bad(`Étape ${i + 1} : la durée doit être comprise entre 0 et ${MAX_MINUTES} minutes.`);
    let id = trim(raw.id) || L.newID();
    if (seen.has(id)) id = L.newID();
    seen.add(id);
    const s = { id, kind, title, minutes, text: trim(raw.text).slice(0, 2000) };
    if (kind === 'data') {
      if (!SLIDES.includes(raw.slide)) throw bad(`Étape ${i + 1} : diapo de données inconnue.`);
      s.slide = raw.slide;
    }
    if (kind === 'postits') {
      const cols = Array.isArray(raw.columns) ? raw.columns : [];
      if (!cols.length || cols.length > MAX_COLUMNS) throw bad(`Étape ${i + 1} : une collecte compte de 1 à ${MAX_COLUMNS} colonnes.`);
      s.columns = cols.map(cleanColumn);
      s.vote = !!raw.vote;
      const v = Math.round(Number(raw.votes) || 3);
      s.votes = Math.min(10, Math.max(1, v));
    }
    return s;
  });
}

// Copie des étapes avec de nouveaux identifiants (étapes et colonnes) : base d'une séance ou d'un modèle.
function copySteps(steps) {
  return steps.map(s => ({ ...s, id: L.newID(), ...(s.columns ? { columns: s.columns.map(c => ({ ...c, id: L.newID() })) } : {}) }));
}

/* ----------------------------- Déroulés ----------------------------- */

const builtinView = () => BUILTIN.map(b => ({ id: b.id, name: b.name, description: b.description, builtin: true, steps: cleanSteps(b.steps()) }));

function createTemplate(body, now = L.nowISO()) {
  const name = trim(body.name).slice(0, 80);
  if (!name) throw bad('Le nom du déroulé est obligatoire.');
  return { id: L.newID(), name, steps: copySteps(cleanSteps(body.steps)), createdAt: now };
}

function updateTemplate(tpl, body) {
  if (body.name !== undefined) {
    const name = trim(body.name).slice(0, 80);
    if (!name) throw bad('Le nom du déroulé est obligatoire.');
    tpl.name = name;
  }
  if (body.steps !== undefined) tpl.steps = cleanSteps(body.steps);
  return tpl;
}

// Déroulé d'origine d'une séance : modèle de l'équipe ou format prédéfini.
function findTemplate(customs, id) {
  return (customs || []).find(x => x.id === id) || builtinView().find(x => x.id === id) || null;
}

/* ----------------------------- Séances ----------------------------- */

function createSession(body, source, now = L.nowISO()) {
  const sprintId = Number(body.sprintId) || 0, sprintName = trim(body.sprintName);
  const name = trim(body.name).slice(0, 100) || `Rétro ${sprintName || 'du sprint'}`;
  return { id: L.newID(), name, sprintId, sprintName, templateName: source.name, steps: copySteps(cleanSteps(source.steps)), notes: [], createdAt: now, updatedAt: now };
}

// Modifie le nom ou les étapes. Les post-its d'une étape supprimée disparaissent ; ceux d'une colonne supprimée passent dans la première.
function updateSession(s, body, now = L.nowISO()) {
  if (body.name !== undefined) {
    const name = trim(body.name).slice(0, 100);
    if (!name) throw bad('Le nom de la séance est obligatoire.');
    s.name = name;
  }
  if (body.steps !== undefined) {
    s.steps = cleanSteps(body.steps);
    const byId = new Map(s.steps.map(x => [x.id, x]));
    s.notes = s.notes.filter(n => byId.has(n.stepId) && byId.get(n.stepId).kind === 'postits');
    for (const n of s.notes) {
      const cols = byId.get(n.stepId).columns;
      if (!cols.some(c => c.id === n.col)) n.col = cols[0].id;
    }
  }
  s.updatedAt = now;
  return s;
}

/* ----------------------------- Post-its ----------------------------- */

function stepOf(s, stepId) {
  const st = s.steps.find(x => x.id === stepId);
  if (!st || st.kind !== 'postits') throw bad('Cette étape ne collecte pas de post-its.');
  return st;
}

function addNote(s, body, now = L.nowISO()) {
  const text = trim(body.text).slice(0, 300);
  if (!text) throw bad('Le post-it est vide.');
  const st = stepOf(s, trim(body.stepId));
  const colId = trim(body.col) || st.columns[0].id;
  if (!st.columns.some(c => c.id === colId)) throw bad('Colonne inconnue.');
  if (s.notes.length >= MAX_NOTES) throw bad(`Une séance contient au plus ${MAX_NOTES} post-its.`);
  const n = { id: L.newID(), stepId: st.id, col: colId, text, author: trim(body.author).slice(0, 60), votes: 0, actionId: '', createdAt: now };
  s.notes.push(n);
  s.updatedAt = now;
  return n;
}

// Modifie un post-it : texte, auteur, colonne, lien vers l'action décidée, ou vote (`vote` : +1 ou -1, jamais sous zéro).
function updateNote(s, id, body, now = L.nowISO()) {
  const n = s.notes.find(x => x.id === id);
  if (!n) return null;
  const st = stepOf(s, n.stepId);
  if (body.text !== undefined) {
    const text = trim(body.text).slice(0, 300);
    if (!text) throw bad('Le post-it est vide.');
    n.text = text;
  }
  if (body.author !== undefined) n.author = trim(body.author).slice(0, 60);
  if (body.col !== undefined) {
    if (!st.columns.some(c => c.id === body.col)) throw bad('Colonne inconnue.');
    n.col = body.col;
  }
  if (body.actionId !== undefined) n.actionId = trim(body.actionId);
  if (body.vote !== undefined) n.votes = Math.max(0, n.votes + (Number(body.vote) > 0 ? 1 : -1));
  s.updatedAt = now;
  return n;
}

function removeNote(s, id, now = L.nowISO()) {
  const before = s.notes.length;
  s.notes = s.notes.filter(x => x.id !== id);
  if (s.notes.length !== before) s.updatedAt = now;
  return s.notes.length !== before;
}

module.exports = {
  KINDS, SLIDES, MAX_STEPS, MAX_COLUMNS,
  cleanSteps, copySteps, builtinView, findTemplate,
  createTemplate, updateTemplate, createSession, updateSession,
  addNote, updateNote, removeNote,
};
