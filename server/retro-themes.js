'use strict';
// Thèmes de regroupement des post-its de la rétrospective : catalogue de thèmes courants (intégrés, plus ceux que l'équipe
// ajoute ou masque dans team.retroThemes) et suggestion de nom, sans IA : simple analyse des mots des post-its, en local.
// Ce module ne contient que les règles, sans accès disque.
//
//  - Thème : { id, name, keywords }. id = 't' + 8 caractères du sha1 du nom normalisé (sans accents, minuscules).
//  - Équipe : team.retroThemes = { custom: [{ id, name }], hidden: [id] }.
//  - Les thèmes d'une séance (nom choisi pour un groupe de post-its) sont gérés dans retro-groupes.js : ils ne dépendent
//    pas de ce catalogue, qui ne sert qu'à les proposer.

const crypto = require('node:crypto');
const { InvalidInput } = require('./suivi');

const MAX_NAME = 60;
const bad = msg => new InvalidInput(msg);
const trim = v => String(v ?? '').trim();
const norm = v => trim(v).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const themeId = name => 't' + crypto.createHash('sha1').update(norm(name)).digest('hex').slice(0, 8);

// Mots-clés sans accents ; les mots du nom du thème comptent aussi à la correspondance.
const RAW = [
  ['Communication', 'communication message mail teams slack information echange transmission annonce canal'],
  ['Outils', 'outil logiciel jira licence application plateforme environnement installation extension'],
  ['Rythme', 'rythme cadence vitesse delai retard urgence pression deadline tempo'],
  ['Qualité', 'qualite bugs anomalie defaut regression recette erreur incident'],
  ['Organisation', 'organisation organiser repartition role responsabilite coordination structure'],
  ['Processus', 'processus process procedure workflow etape validation circuit regle'],
  ['Collaboration', 'collaboration entraide collaborer binome pair ensemble solidarite partage'],
  ['Dette technique', 'dette refactoring legacy ancien maintenance obsolete nettoyage'],
  ['Tests', 'test automatisation couverture integration unitaire e2e'],
  ['Déploiement', 'deploiement livraison release production pipeline version'],
  ['Réunions', 'reunion daily rituel meeting agenda atelier retrospective'],
  ['Priorités', 'priorite priorisation backlog arbitrage urgent important choix focus'],
  ['Charge de travail', 'charge surcharge capacite fatigue heures debordement disponibilite'],
  ['Ambiance', 'ambiance moral motivation humeur stress bienveillance cohesion convivialite'],
  ['Formation', 'formation apprentissage competence coaching mentorat connaissance'],
  ['Documentation', 'documentation document wiki confluence specification notice tutoriel guide'],
  ['Support', 'support astreinte ticket assistance hotline helpdesk depannage'],
  ['Clients', 'client utilisateur usager feedback demo besoin sponsor'],
  ['Planification', 'planification planifier anticipation calendrier echeance roadmap jalon prevoir'],
  ['Estimations', 'estimation estimer poker chiffrage complexite story taille'],
  ['Autonomie', 'autonomie decision confiance liberte delegation initiative responsabiliser'],
  ['Dépendances', 'dependance blocage bloque attente externe fournisseur prerequis'],
  ['Sécurité', 'securite vulnerabilite acces droits chiffrement audit conformite'],
  ['Performance', 'performance lenteur lent latence optimisation memoire requete rapidite'],
];
const BUILTIN = RAW.map(([name, kw]) => ({ id: themeId(name), name, keywords: kw.split(' ') }));

const store = team => (team.retroThemes = team.retroThemes || { custom: [], hidden: [] });

function allThemes(team) {
  const rt = (team && team.retroThemes) || { custom: [], hidden: [] };
  const hidden = new Set(rt.hidden || []);
  return [...BUILTIN.map(t => ({ ...t, custom: false })), ...(rt.custom || []).map(t => ({ ...t, keywords: [], custom: true }))]
    .map(t => ({ ...t, hidden: hidden.has(t.id) }));
}

function addCustom(team, body) {
  const name = trim(body && body.name);
  if (!name) throw bad('Écrivez le nom du thème.');
  if (name.length > MAX_NAME) throw bad(`Un nom de thème fait au plus ${MAX_NAME} caractères.`);
  const id = themeId(name);
  if (allThemes(team).some(t => t.id === id)) throw bad('Ce thème existe déjà.');
  const t = { id, name };
  store(team).custom.push(t);
  return t;
}

function setHidden(team, id, hidden) {
  if (!allThemes(team).some(t => t.id === id)) throw bad('Thème inconnu.');
  const rt = store(team), set = new Set(rt.hidden);
  if (hidden) set.add(id); else set.delete(id);
  rt.hidden = [...set];
}

function removeCustom(team, id) {
  const rt = store(team);
  const n = rt.custom.length;
  rt.custom = rt.custom.filter(t => t.id !== id);
  if (rt.custom.length === n) return false;
  rt.hidden = rt.hidden.filter(h => h !== id);
  return true;
}

/* ----------------------------- Suggestion de nom ----------------------------- */

const STOP = new Set(('alors ainsi apres assez aucun aussi autre autres avant avec avez avoir avons beaucoup cela celui cette chaque chez comme dans depuis donc encore entre '
  + 'elles etre faire faut fait ici jamais leur leurs lors mais manque mettre moins nous parce pendant peut plus pour quand sans sont sous tous tout toujours tres trop vers vous '
  + 'plusieurs quelque quelques notre votre nos vos ces ses une des les aux par sur est pas que qui quoi dont elle ils on').split(' '));

// Mots exploitables d'un texte : sans accents, en minuscules, 4 lettres au moins, hors mots vides ; `shown` garde la forme d'origine.
function words(text, shown) {
  const out = [];
  const raw = trim(text).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  for (const w of raw) {
    const n = norm(w);
    if (n.length < 4 || STOP.has(n) || /^\d+$/.test(n)) continue;
    if (!shown.has(n)) shown.set(n, w);
    out.push(n);
  }
  return out;
}

// Deux mots se correspondent s'ils sont égaux, si le plus court (4 lettres au moins) commence le plus long, ou s'ils partagent 5 lettres de début.
function close(a, b) {
  const [s, l] = a.length <= b.length ? [a, b] : [b, a];
  if (s.length >= 4 && l.startsWith(s)) return true;
  let i = 0;
  while (i < s.length && s[i] === l[i]) i++;
  return i >= 5;
}

// `themes` : thèmes visibles ({ id, name, keywords }). Renvoie { name, themeId, from: 'liste' | 'mots' }, ou null s'il n'y a aucun mot exploitable.
function suggestName(texts, themes) {
  const shown = new Map();
  const tokens = (Array.isArray(texts) ? texts : []).flatMap(t => words(t, shown));
  if (!tokens.length) return null;
  let best = null, bestScore = 0;
  for (const th of themes || []) {
    const kws = [...(th.keywords || []), ...words(th.name, new Map())];
    const score = tokens.filter(tok => kws.some(k => close(tok, k))).length;
    if (score > bestScore) { best = th; bestScore = score; }
  }
  if (best) return { name: best.name, themeId: best.id, from: 'liste' };
  const freq = new Map();
  for (const tok of tokens) freq.set(tok, (freq.get(tok) || 0) + 1);
  let top = '', topN = 0;
  for (const [tok, n] of freq) if (n > topN) { top = tok; topN = n; }
  const w = shown.get(top);
  return { name: w.charAt(0).toUpperCase() + w.slice(1), themeId: '', from: 'mots' };
}

module.exports = { BUILTIN, themeId, allThemes, addCustom, setHidden, removeCustom, suggestName };
