'use strict';
// Animation de rétrospective : déroulés (modèles réutilisables), séances par sprint et post-its collectés en direct.
// Stockés par équipe (t.retroTemplates, t.retroSessions) ; ce module ne contient que les règles, sans accès disque.
//
//  - Étape : { id, kind: 'text' | 'data' | 'postits' | 'actions' | 'draw' | 'board' | 'checkin' | 'roti' | 'summary' | 'group' | 'vote', title, minutes, text, icon,
//              slide (kind data), columns [{ id, label, emoji, color }] + vote + votes (kind postits),
//              draw 'question' | 'member' | 'icebreaker' + questions (question) ou categories + seconds (icebreaker) (kind draw),
//              source (kind vote : id d'une collecte postits ou board placée avant ; c'est dans cette étape que le vote s'ouvre et se ferme),
//              source (kind group : id d'une collecte kind postits placée avant ; regroupe ses post-its par thèmes),
//              scene 'route' | 'voilier' | 'montagne' | … | 'custom' (liste SCENES) + bgImage + columns + vote (kind board : post-its placés librement) }
//  - Déroulé (modèle) : { id, name, steps, theme, bgImage, createdAt }. Les formats prédéfinis (BUILTIN) ne sont pas stockés.
//  - Séance : { id, name, sprintId, sprintName, templateName, steps, theme, bgImage, notes, themes, checkins, roti, asked, createdAt, updatedAt }
//    themes : { idCollecte: [{ id, name }] } (voir retro-groupes.js)
//    checkins : { idÉtape: { membre: 'soleil'|'nuage'|'brouillard'|'orage' } } ; asked : [{ q: idQuestion, text, at }] (questions posées au brise-glace)
//    theme : décor de l'animation ; bgImage : image de fond importée (data URL réduite par le navigateur).
//    Elle copie les étapes du déroulé choisi : modifier la séance ne change pas le modèle, et inversement.
//  - Post-it : { id, stepId, col, text, author, votes, reactions { émoji: nombre }, actionId, theme (id d'un thème de la collecte, '' si aucun), x, y (kind board : % du décor), createdAt }

const L = require('./logic');
const { CATEGORIES } = require('./retro-questions');
const { FORMATS, buildFlow } = require('./retro-formats');
const G = require('./retro-groupes');
const { InvalidInput } = require('./suivi');

const trim = v => String(v ?? '').trim();
const bad = msg => new InvalidInput(msg);

const KINDS = ['text', 'data', 'postits', 'actions', 'draw', 'board', 'checkin', 'roti', 'summary', 'group', 'vote'];
const SCENES = ['route', 'voilier', 'montagne', 'etoile', 'montgolfiere', 'speedboat', 'cochons', 'journal', 'film', 'chapeaux', 'rose', 'swot', 'meteo', 'frise', 'pourquoi', 'feux', 'custom'];
// Diapos de données du sprint, calculées côté navigateur à partir des photos et de Jira.
const SLIDES = ['goal', 'stats', 'trend', 'journeys', 'unfinished', 'impediments', 'lastActions'];
const MAX_STEPS = 30, MAX_COLUMNS = 6, MAX_NOTES = 500, MAX_MINUTES = 180, MAX_QUESTIONS = 40;
const THEMES = ['sobre', 'ocean', 'espace', 'cinema', 'jungle', 'aurore', 'sunset', 'montagne', 'ville', 'dunes', 'zen', 'blueprint', 'graphite', 'volcan', 'papier'];
const COLORS = ['yellow', 'pink', 'blue', 'green', 'orange', 'purple', 'red', 'teal'];
const REACTIONS = ['👍', '🔥', '👏', '💡'];   // proposées à l'ajout
const LEGACY_REACTIONS = ['😂', '❤️'];       // enregistrées avant la refonte : toujours lisibles et retirables
const DRAWS = ['question', 'member', 'icebreaker'];
const CHECKIN_WEATHER = ['soleil', 'nuage', 'brouillard', 'orage'];   // clés de la table W du navigateur
const MAX_ASKED = 200;
const MAX_IMAGE = 900000;   // caractères de la data URL ; le navigateur réduit l'image avant l'envoi

/* ----------------------------- Étapes ----------------------------- */

function cleanColumn(c) {
  const label = trim(c && c.label).slice(0, 40);
  if (!label) throw bad('Chaque colonne doit avoir un titre.');
  const color = trim(c.color);
  if (color && !COLORS.includes(color)) throw bad('Couleur de colonne inconnue.');
  return { id: trim(c.id) || L.newID(), label, emoji: trim(c.emoji).slice(0, 8), color };
}

// Valide et normalise une liste d'étapes ; les identifiants manquants sont créés.
function cleanSteps(list) {
  if (!Array.isArray(list) || !list.length) throw bad('Un déroulé contient au moins une étape.');
  if (list.length > MAX_STEPS) throw bad(`Un déroulé contient au plus ${MAX_STEPS} étapes.`);
  const seen = new Set(), kinds = new Map(), grouped = new Set();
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
    kinds.set(id, kind);
    const s = { id, kind, title, minutes, text: trim(raw.text).slice(0, 2000), icon: trim(raw.icon).slice(0, 8) };
    if (kind === 'group') {
      const source = trim(raw.source);
      if (kinds.get(source) !== 'postits') throw bad(`Étape ${i + 1} : choisissez la collecte à regrouper (une collecte en colonnes placée avant).`);
      if (grouped.has(source)) throw bad(`Étape ${i + 1} : cette collecte est déjà regroupée par une autre étape.`);
      grouped.add(source);
      s.source = source;
    }
    if (kind === 'vote') {
      const source = trim(raw.source);
      if (kinds.get(source) !== 'postits' && kinds.get(source) !== 'board') throw bad(`Étape ${i + 1} : choisissez la collecte à voter (une collecte placée avant).`);
      s.source = source;
    }
    if (kind === 'data') {
      if (!SLIDES.includes(raw.slide)) throw bad(`Étape ${i + 1} : diapo de données inconnue.`);
      s.slide = raw.slide;
    }
    if (kind === 'draw') {
      if (!DRAWS.includes(raw.draw)) throw bad(`Étape ${i + 1} : type de tirage inconnu.`);
      s.draw = raw.draw;
      if (raw.draw === 'icebreaker') {
        s.categories = (Array.isArray(raw.categories) ? raw.categories : []).filter(c => CATEGORIES.some(x => x.key === c));
        const sec = Math.round(Number(raw.seconds));
        s.seconds = Number.isFinite(sec) && sec > 0 ? Math.min(120, Math.max(10, sec)) : 30;
      }
      if (raw.draw === 'question') {
        const qs = (Array.isArray(raw.questions) ? raw.questions : []).map(q => trim(q).slice(0, 200)).filter(Boolean);
        if (!qs.length) throw bad(`Étape ${i + 1} : indiquez au moins une question à tirer.`);
        if (qs.length > MAX_QUESTIONS) throw bad(`Étape ${i + 1} : au plus ${MAX_QUESTIONS} questions.`);
        s.questions = qs;
      }
    }
    if (kind === 'board') {
      if (!SCENES.includes(raw.scene)) throw bad(`Étape ${i + 1} : décor inconnu.`);
      s.scene = raw.scene;
      s.bgImage = raw.scene === 'custom' ? cleanImage(raw.bgImage) : '';
    }
    if (kind === 'postits' || kind === 'board') {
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
  const ids = new Map(steps.map(s => [s.id, L.newID()]));
  return steps.map(s => ({ ...s, id: ids.get(s.id), ...(s.source ? { source: ids.get(s.source) || s.source } : {}), ...(s.columns ? { columns: s.columns.map(c => ({ ...c, id: L.newID() })) } : {}), ...(s.questions ? { questions: [...s.questions] } : {}), ...(s.categories ? { categories: [...s.categories] } : {}) }));
}

/* ----------------------------- Décor ----------------------------- */

function cleanTheme(v) {
  const t = trim(v);
  if (!t) return 'sobre';
  if (!THEMES.includes(t)) throw bad('Thème inconnu.');
  return t;
}
function cleanImage(v, max = MAX_IMAGE) {
  const s = trim(v);
  if (!s) return '';
  if (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(s)) throw bad('Image non valide : PNG, JPEG ou WebP.');
  if (s.length > max) throw bad('Image trop lourde : choisissez-en une plus petite.');
  return s;
}

/* ----------------------------- Déroulés ----------------------------- */

// Formats prédéfinis : fil conducteur complet autour de la collecte du format (voir retro-formats.js).
const formatView = f => {
  const steps = cleanSteps(buildFlow(f));
  return { id: f.id, name: f.name, description: f.description, builtin: true, theme: f.theme, bgImage: '', category: f.category, tags: f.tags,
    minutes: steps.reduce((n, x) => n + x.minutes, 0), columns: f.collect.columns.map(x => ({ ...x })), scene: f.collect.scene || '', steps };
};
const builtinView = () => FORMATS.map(formatView);

function createTemplate(body, now = L.nowISO()) {
  const name = trim(body.name).slice(0, 80);
  if (!name) throw bad('Le nom du déroulé est obligatoire.');
  return { id: L.newID(), name, steps: copySteps(cleanSteps(body.steps)), theme: cleanTheme(body.theme), bgImage: cleanImage(body.bgImage), createdAt: now };
}

function updateTemplate(tpl, body) {
  if (body.name !== undefined) {
    const name = trim(body.name).slice(0, 80);
    if (!name) throw bad('Le nom du déroulé est obligatoire.');
    tpl.name = name;
  }
  if (body.steps !== undefined) tpl.steps = cleanSteps(body.steps);
  if (body.theme !== undefined) tpl.theme = cleanTheme(body.theme);
  if (body.bgImage !== undefined) tpl.bgImage = cleanImage(body.bgImage);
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
  return { id: L.newID(), name, sprintId, sprintName, templateName: source.name, steps: copySteps(cleanSteps(source.steps)),
    theme: cleanTheme(body.theme !== undefined ? body.theme : source.theme), bgImage: cleanImage(body.bgImage !== undefined ? body.bgImage : source.bgImage), notes: [], themes: {}, checkins: {}, roti: {}, asked: [], createdAt: now, updatedAt: now };
}

// Modifie le nom ou les étapes. Les post-its d'une étape supprimée disparaissent ; ceux d'une colonne supprimée passent dans la première.
function updateSession(s, body, now = L.nowISO()) {
  if (body.name !== undefined) {
    const name = trim(body.name).slice(0, 100);
    if (!name) throw bad('Le nom de la séance est obligatoire.');
    s.name = name;
  }
  if (body.theme !== undefined) s.theme = cleanTheme(body.theme);
  if (body.bgImage !== undefined) s.bgImage = cleanImage(body.bgImage);
  if (body.steps !== undefined) {
    s.steps = cleanSteps(body.steps);
    const byId = new Map(s.steps.map(x => [x.id, x]));
    s.notes = s.notes.filter(n => byId.has(n.stepId) && ['postits', 'board'].includes(byId.get(n.stepId).kind));
    for (const n of s.notes) {
      const cols = byId.get(n.stepId).columns;
      if (!cols.some(c => c.id === n.col)) n.col = cols[0].id;
    }
    G.cleanAfterStepsChange(s);
    const checkinIds = new Set(s.steps.filter(x => x.kind === 'checkin').map(x => x.id));
    for (const id of Object.keys(s.checkins || {})) if (!checkinIds.has(id)) delete s.checkins[id];
    const rotiIds = new Set(s.steps.filter(x => x.kind === 'roti').map(x => x.id));
    for (const id of Object.keys(s.roti || {})) if (!rotiIds.has(id)) delete s.roti[id];
  }
  s.updatedAt = now;
  return s;
}

/* ----------------------------- Post-its ----------------------------- */

function stepOf(s, stepId) {
  const st = s.steps.find(x => x.id === stepId);
  if (!st || (st.kind !== 'postits' && st.kind !== 'board')) throw bad('Cette étape ne collecte pas de post-its.');
  return st;
}

// Position d'un post-it sur un décor : pourcentage de la largeur et de la hauteur (le coin haut-gauche du post-it).
const pct = (v, def) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(95, Math.max(0, Math.round(Number(v) * 10) / 10)) : def);

function addNote(s, body, now = L.nowISO()) {
  const text = trim(body.text).slice(0, 300);
  if (!text) throw bad('Le post-it est vide.');
  const st = stepOf(s, trim(body.stepId));
  const colId = trim(body.col) || st.columns[0].id;
  if (!st.columns.some(c => c.id === colId)) throw bad('Colonne inconnue.');
  if (s.notes.length >= MAX_NOTES) throw bad(`Une séance contient au plus ${MAX_NOTES} post-its.`);
  const n = { id: L.newID(), stepId: st.id, col: colId, text, author: trim(body.author).slice(0, 60), votes: 0, reactions: {}, actionId: '', theme: '', createdAt: now };
  if (st.kind === 'board') { n.x = pct(body.x, 10); n.y = pct(body.y, 10); }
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
  if (body.theme !== undefined) {
    const th = trim(body.theme);
    if (th && !G.themesOf(s, n.stepId).some(t => t.id === th)) throw bad('Thème inconnu.');
    n.theme = th;
  }
  if (st.kind === 'board') {
    if (body.x !== undefined) n.x = pct(body.x, n.x);
    if (body.y !== undefined) n.y = pct(body.y, n.y);
  }
  if (body.vote !== undefined) {
    // Le Scrum Master vote comme un participant : au plus `votes` voix (3 par défaut) sur l'ensemble des post-its de la collecte.
    const d = Number(body.vote) > 0 ? 1 : -1, budget = st.votes || 3;
    if (d > 0) {
      const spent = s.notes.filter(x => x.stepId === n.stepId).reduce((t, x) => t + (x.smVotes || 0), 0);
      if (spent >= budget) throw bad(`Vous avez utilisé vos ${budget} voix.`);
      n.smVotes = (n.smVotes || 0) + 1;
    } else {
      if (!n.smVotes) throw bad('Vous n’avez pas voté pour ce post-it.');
      n.smVotes--;
    }
    n.votes = Math.max(0, n.votes + d);
  }
  // Réaction par émoji : `react` en ajoute une, `unreact` en retire une (l'émoji disparaît à zéro).
  for (const [k, d] of [['react', 1], ['unreact', -1]]) {
    if (body[k] === undefined) continue;
    n.reactions = n.reactions || {};
    const known = k === 'react' ? REACTIONS.includes(body[k]) : REACTIONS.includes(body[k]) || LEGACY_REACTIONS.includes(body[k]) || body[k] in n.reactions;
    if (!known) throw bad('Réaction inconnue.');
    const v = (n.reactions[body[k]] || 0) + d;
    if (v > 0) n.reactions[body[k]] = v; else delete n.reactions[body[k]];
  }
  s.updatedAt = now;
  return n;
}

function removeNote(s, id, now = L.nowISO()) {
  const before = s.notes.length;
  s.notes = s.notes.filter(x => x.id !== id);
  if (s.notes.length !== before) s.updatedAt = now;
  return s.notes.length !== before;
}

/* ----------------------------- Check-in et historique ----------------------------- */

// Réponse de check-in d'un membre (météo du moment). `weather` vide : on retire sa réponse. Renvoie les réponses de l'étape.
function setCheckin(s, body, now = L.nowISO()) {
  const st = s.steps.find(x => x.id === trim(body.stepId));
  if (!st) throw bad('Étape inconnue.');
  if (st.kind !== 'checkin') throw bad('Cette étape n\u2019est pas un check-in.');
  const member = trim(body.member).slice(0, 60);
  if (!member) throw bad('Indiquez le membre.');
  const weather = trim(body.weather);
  if (weather && !CHECKIN_WEATHER.includes(weather)) throw bad('Météo inconnue.');
  s.checkins = s.checkins || {};
  const cur = s.checkins[st.id] = s.checkins[st.id] || {};
  if (weather) cur[member] = weather; else delete cur[member];
  s.updatedAt = now;
  return cur;
}

// Personnes présentes à la séance : celles pointées au check-in ; sans check-in, l'équipe active (`roster`).
function rotiEligible(s, roster = []) {
  const names = new Set();
  for (const st of s.steps.filter(x => x.kind === 'checkin')) for (const n of Object.keys((s.checkins || {})[st.id] || {})) names.add(n);
  // Les participants arrivés par une séance ouverte sont présents d'office (même s'ils sont venus après le check-in).
  const joined = Object.values((s.live && s.live.participants) || {}).map(p => p.name);
  if (names.size) { joined.forEach(n => names.add(n)); return [...names]; }
  return [...new Set([...roster, ...joined])];
}

// ROTI (utilité de la rétro) : un vote de 1 à 5 par personne présente (le second vote d'une personne remplace le premier ;
// la note 0 retire son vote). Le nombre de votes ne dépasse donc jamais le nombre de présents. Renvoie { membre: note }.
function setRoti(s, body, roster = [], now = L.nowISO()) {
  const st = s.steps.find(x => x.id === trim(body.stepId));
  if (!st) throw bad('Étape inconnue.');
  if (st.kind !== 'roti') throw bad('Cette étape n\u2019est pas un ROTI.');
  const member = trim(body.member).slice(0, 60);
  if (!member) throw bad('Indiquez le membre.');
  const score = Number(body.score);
  if (!Number.isInteger(score) || score < 0 || score > 5) throw bad('La note est un entier de 1 à 5.');
  s.roti = s.roti || {};
  let cur = s.roti[st.id] || {};
  if ('1' in cur && '5' in cur) cur = {};   // première version : comptage par note, sans les noms
  if (score) {
    const eligible = rotiEligible(s, roster);
    if (!eligible.length) throw bad('Aucune personne présente : faites d\u2019abord le check-in.');
    if (!eligible.includes(member)) throw bad('Ce membre ne fait pas partie des personnes présentes.');
    cur[member] = score;
  } else delete cur[member];
  s.roti[st.id] = cur;
  s.updatedAt = now;
  return cur;
}

// Garde la trace des questions posées (texte compris, la question peut être masquée ou supprimée ensuite).
function recordAsked(s, question, now = L.nowISO()) {
  s.asked = s.asked || [];
  s.asked.push({ q: String(question.id), text: String(question.text), at: now });
  if (s.asked.length > MAX_ASKED) s.asked = s.asked.slice(-MAX_ASKED);
  s.updatedAt = now;
}

module.exports = {
  KINDS, SLIDES, SCENES, THEMES, COLORS, REACTIONS, MAX_STEPS, MAX_COLUMNS,
  cleanSteps, copySteps, builtinView, formatView, findTemplate,
  createTemplate, updateTemplate, createSession, updateSession,
  addNote, updateNote, removeNote, cleanImage, setCheckin, setRoti, rotiEligible, recordAsked, CHECKIN_WEATHER,
};
