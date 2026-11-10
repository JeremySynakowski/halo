'use strict';
// Animation de rétrospective : déroulés (modèles réutilisables), séances par sprint et post-its collectés en direct.
// Stockés par équipe (t.retroTemplates, t.retroSessions) ; ce module ne contient que les règles, sans accès disque.
//
//  - Étape : { id, kind: 'text' | 'data' | 'postits' | 'actions' | 'draw' | 'board' | 'checkin', title, minutes, text, icon,
//              slide (kind data), columns [{ id, label, emoji, color }] + vote + votes (kind postits),
//              draw 'question' | 'member' | 'icebreaker' + questions (question) ou categories + seconds (icebreaker) (kind draw),
//              scene 'route' | 'voilier' | 'montagne' | 'custom' + bgImage + columns + vote (kind board : post-its placés librement) }
//  - Déroulé (modèle) : { id, name, steps, theme, bgImage, createdAt }. Les formats prédéfinis (BUILTIN) ne sont pas stockés.
//  - Séance : { id, name, sprintId, sprintName, templateName, steps, theme, bgImage, notes, checkins, asked, createdAt, updatedAt }
//    checkins : { idÉtape: { membre: 'soleil'|'nuage'|'brouillard'|'orage' } } ; asked : [{ q: idQuestion, text, at }] (questions posées au brise-glace)
//    theme : décor de l'animation ; bgImage : image de fond importée (data URL réduite par le navigateur).
//    Elle copie les étapes du déroulé choisi : modifier la séance ne change pas le modèle, et inversement.
//  - Post-it : { id, stepId, col, text, author, votes, reactions { émoji: nombre }, actionId, x, y (kind board : % du décor), createdAt }

const L = require('./logic');
const { CATEGORIES } = require('./retro-questions');
const { InvalidInput } = require('./suivi');

const trim = v => String(v ?? '').trim();
const bad = msg => new InvalidInput(msg);

const KINDS = ['text', 'data', 'postits', 'actions', 'draw', 'board', 'checkin'];
const SCENES = ['route', 'voilier', 'montagne', 'custom'];
// Diapos de données du sprint, calculées côté navigateur à partir des photos et de Jira.
const SLIDES = ['goal', 'stats', 'trend', 'journeys', 'unfinished', 'impediments', 'lastActions'];
const MAX_STEPS = 30, MAX_COLUMNS = 6, MAX_NOTES = 500, MAX_MINUTES = 180, MAX_QUESTIONS = 40;
const THEMES = ['sobre', 'ocean', 'espace', 'cinema', 'jungle'];
const COLORS = ['yellow', 'pink', 'blue', 'green', 'orange', 'purple', 'red', 'teal'];
const REACTIONS = ['👍', '🔥', '👏', '💡'];   // proposées à l'ajout
const LEGACY_REACTIONS = ['😂', '❤️'];       // enregistrées avant la refonte : toujours lisibles et retirables
const DRAWS = ['question', 'member', 'icebreaker'];
const CHECKIN_WEATHER = ['soleil', 'nuage', 'brouillard', 'orage'];   // clés de la table W du navigateur
const MAX_ASKED = 200;
const MAX_IMAGE = 900000;   // caractères de la data URL ; le navigateur réduit l'image avant l'envoi

const QUESTIONS = [
  'Quel super-pouvoir aurait aidé l’équipe pendant ce sprint ?',
  'Si ce sprint était un film, quel serait son titre ?',
  'Quel est le meilleur moment du sprint ?',
  'Quelle petite victoire n’a pas été assez fêtée ?',
  'Un mot pour résumer ce sprint ?',
  'Qui voulez-vous remercier, et pourquoi ?',
  'Si ce sprint était une météo, laquelle serait-ce ?',
  'Qu’avez-vous appris de nouveau ces deux dernières semaines ?',
];

const col = (label, emoji, color) => ({ id: L.newID(), label, emoji, color });

// Étape de données ou de texte, pour composer les formats prédéfinis.
const boardStep = (title, text, minutes, scene, columns) => ({ kind: 'board', title, text, minutes, scene, bgImage: '', columns, vote: true, votes: 3, icon: '🗺️' });
const dataStep = (title, slide, minutes, icon = '📊') => ({ kind: 'data', title, slide, minutes, text: '', icon });
const textStep = (title, text, minutes, icon = '') => ({ kind: 'text', title, text, minutes, icon });
const postitsStep = (title, text, minutes, columns, vote = true) => ({ kind: 'postits', title, text, minutes, columns, vote, votes: 3, icon: '📝' });
const actionsStep = (title, text, minutes) => ({ kind: 'actions', title, text, minutes, icon: '🎯' });
const drawStep = (title, draw, minutes, icon) => ({ kind: 'draw', title, draw, minutes, text: '', icon, ...(draw === 'question' ? { questions: [...QUESTIONS] } : {}) });

const opening = () => [
  textStep('Bienvenue', 'Rappel du cadre : on parle de ce qui s’est passé, pas des personnes. Ce qui est dit ici reste ici.', 3, '👋'),
  drawStep('Brise-glace', 'question', 3, '🎲'),
  dataStep('Le sprint en chiffres', 'stats', 4),
  dataStep('Les actions de la dernière rétro', 'lastActions', 5, '✅'),
];
const closing = () => [
  actionsStep('Décider des actions', 'Retenez peu d’actions, concrètes, avec un responsable et une échéance.', 10),
  textStep('Clôture', 'Un mot chacun sur cette rétro : utile, à améliorer ?', 3, '🎉'),
];

// Formats prédéfinis. Les identifiants des colonnes et des étapes sont régénérés à chaque copie (voir instantiate).
const BUILTIN = [
  { id: 'builtin-ssc', name: 'Start / Stop / Continue', theme: 'jungle', description: 'Le classique : ce qu’on commence, arrête et continue.',
    steps: () => [...opening(), postitsStep('Collecte', 'Chacun écrit ses post-its : qu’est-ce qu’on devrait commencer, arrêter, continuer ?', 10,
      [col('Start', '🟢', 'green'), col('Stop', '🔴', 'red'), col('Continue', '🔵', 'blue')]), ...closing()] },
  { id: 'builtin-msg', name: 'Mad / Sad / Glad', theme: 'cinema', description: 'Pour dire ce qu’on a ressenti pendant le sprint.',
    steps: () => [...opening(), postitsStep('Collecte', 'Qu’est-ce qui vous a énervé, attristé, réjoui ?', 10,
      [col('Mad', '😠', 'red'), col('Sad', '😢', 'blue'), col('Glad', '😀', 'yellow')]), ...closing()] },
  { id: 'builtin-4l', name: '4L', theme: 'espace', description: 'Liked, Learned, Lacked, Longed for.',
    steps: () => [...opening(), postitsStep('Collecte', 'Qu’avez-vous aimé, appris, manqué, désiré ?', 10,
      [col('Liked', '❤️', 'pink'), col('Learned', '💡', 'yellow'), col('Lacked', '🕳️', 'purple'), col('Longed for', '✨', 'teal')]), ...closing()] },
  { id: 'builtin-voilier', name: 'Voilier', theme: 'ocean', description: 'Le vent nous pousse, les ancres nous freinent, les rochers nous menacent.',
    steps: () => [...opening(), postitsStep('Collecte', 'Qu’est-ce qui nous fait avancer ? Qu’est-ce qui nous freine ? Quels risques voyez-vous devant ?', 12,
      [col('Vent', '🌬️', 'teal'), col('Ancres', '⚓', 'blue'), col('Rochers', '🪨', 'orange')]), ...closing()] },
  { id: 'builtin-route', name: 'La route du sprint', theme: 'sobre', description: 'On place les post-its sur la route : ce qui nous a fait avancer, les obstacles, les idées.',
    steps: () => [...opening(), boardStep('La route du sprint', 'Placez vos post-its sur la route, du départ à l’arrivée.', 12, 'route',
      [col('Ce qui a fait avancer', '🚀', 'green'), col('Obstacles', '🚧', 'red'), col('Idées', '💡', 'yellow')]), ...closing()] },
  { id: 'builtin-montagne', name: 'L’ascension', theme: 'sobre', description: 'Le sommet à atteindre, ce qui nous a aidés, ce qui nous a ralentis.',
    steps: () => [...opening(), boardStep('L’ascension', 'Placez vos post-its sur la montagne : où en est-on, qu’est-ce qui nous porte, qu’est-ce qui nous ralentit ?', 12, 'montagne',
      [col('Ce qui nous porte', '🧗', 'blue'), col('Ce qui nous ralentit', '🪨', 'orange'), col('Pour le sommet', '🚩', 'purple')]), ...closing()] },
  { id: 'builtin-meteo', name: 'Météo', theme: 'sobre', description: 'Au diapason de Halo : soleil, nuages, orages.',
    steps: () => [...opening(), dataStep('La météo de l’équipe', 'trend', 4, '🌦️'), dataStep('Sujets passés par le brouillard ou l’orage', 'journeys', 5, '⛈️'),
      postitsStep('Collecte', 'Qu’est-ce qui nous a fait du bien, qui a fait de l’ombre, qui a fait de l’orage ?', 10,
        [col('Soleil', '☀️', 'yellow'), col('Nuages', '☁️', 'blue'), col('Orages', '⛈️', 'purple')]), ...closing()] },
];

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
    const s = { id, kind, title, minutes, text: trim(raw.text).slice(0, 2000), icon: trim(raw.icon).slice(0, 8) };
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
  return steps.map(s => ({ ...s, id: L.newID(), ...(s.columns ? { columns: s.columns.map(c => ({ ...c, id: L.newID() })) } : {}), ...(s.questions ? { questions: [...s.questions] } : {}), ...(s.categories ? { categories: [...s.categories] } : {}) }));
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

const builtinView = () => BUILTIN.map(b => ({ id: b.id, name: b.name, description: b.description, builtin: true, theme: b.theme, bgImage: '', steps: cleanSteps(b.steps()) }));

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
    theme: cleanTheme(body.theme !== undefined ? body.theme : source.theme), bgImage: cleanImage(body.bgImage !== undefined ? body.bgImage : source.bgImage), notes: [], checkins: {}, asked: [], createdAt: now, updatedAt: now };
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
    const checkinIds = new Set(s.steps.filter(x => x.kind === 'checkin').map(x => x.id));
    for (const id of Object.keys(s.checkins || {})) if (!checkinIds.has(id)) delete s.checkins[id];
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
  const n = { id: L.newID(), stepId: st.id, col: colId, text, author: trim(body.author).slice(0, 60), votes: 0, reactions: {}, actionId: '', createdAt: now };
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
  if (st.kind === 'board') {
    if (body.x !== undefined) n.x = pct(body.x, n.x);
    if (body.y !== undefined) n.y = pct(body.y, n.y);
  }
  if (body.vote !== undefined) n.votes = Math.max(0, n.votes + (Number(body.vote) > 0 ? 1 : -1));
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

// Garde la trace des questions posées (texte compris, la question peut être masquée ou supprimée ensuite).
function recordAsked(s, question, now = L.nowISO()) {
  s.asked = s.asked || [];
  s.asked.push({ q: String(question.id), text: String(question.text), at: now });
  if (s.asked.length > MAX_ASKED) s.asked = s.asked.slice(-MAX_ASKED);
  s.updatedAt = now;
}

module.exports = {
  KINDS, SLIDES, SCENES, THEMES, COLORS, REACTIONS, QUESTIONS, MAX_STEPS, MAX_COLUMNS,
  cleanSteps, copySteps, builtinView, findTemplate,
  createTemplate, updateTemplate, createSession, updateSession,
  addNote, updateNote, removeNote, cleanImage, setCheckin, recordAsked, CHECKIN_WEATHER,
};
