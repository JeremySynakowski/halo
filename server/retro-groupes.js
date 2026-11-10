'use strict';
// Thèmes d'une séance de rétrospective : noms donnés aux groupes de post-its d'une collecte (étape « Regrouper », kind group).
// Ce module ne contient que les règles, sans accès disque ; il ne dépend pas de retro.js (qui l'importe).
//
//  - Séance : themes { [idÉtapeCollecte]: [{ id, name }] } ; absent sur les séances anciennes (lu comme vide).
//  - Post-it : theme = id d'un thème de sa collecte, '' ou absent s'il n'est rangé nulle part.
//  - Le catalogue de thèmes courants de l'équipe (à proposer) est dans retro-themes.js.

const L = require('./logic');
const { InvalidInput } = require('./suivi');

const MAX_THEMES = 30, MAX_NAME = 60;
const bad = msg => new InvalidInput(msg);
const trim = v => String(v ?? '').trim();
const norm = v => trim(v).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const themesOf = (s, stepId) => ((s.themes || {})[stepId]) || [];

function cleanName(list, name, exceptId) {
  const n = trim(name);
  if (!n) throw bad('Donnez un nom au thème.');
  if (n.length > MAX_NAME) throw bad(`Un nom de thème fait au plus ${MAX_NAME} caractères.`);
  if (list.some(t => t.id !== exceptId && norm(t.name) === norm(n))) throw bad('Ce thème existe déjà dans cette collecte.');
  return n;
}

function addTheme(s, body, now = L.nowISO()) {
  const stepId = trim(body && body.stepId);
  if (!s.steps.some(x => x.kind === 'group' && x.source === stepId)) throw bad('Cette collecte n’a pas d’étape de regroupement.');
  const list = (s.themes = s.themes || {})[stepId] = themesOf(s, stepId);
  const name = cleanName(list, body.name);
  if (list.length >= MAX_THEMES) throw bad(`Une collecte compte au plus ${MAX_THEMES} thèmes.`);
  const t = { id: L.newID(), name };
  list.push(t);
  s.updatedAt = now;
  return t;
}

function findTheme(s, themeId) {
  for (const [stepId, list] of Object.entries(s.themes || {})) {
    const t = list.find(x => x.id === themeId);
    if (t) return { stepId, list, t };
  }
  return null;
}

function renameTheme(s, themeId, name, now = L.nowISO()) {
  const f = findTheme(s, themeId);
  if (!f) return null;
  f.t.name = cleanName(f.list, name, themeId);
  s.updatedAt = now;
  return f.t;
}

function removeTheme(s, themeId, now = L.nowISO()) {
  const f = findTheme(s, themeId);
  if (!f) return false;
  s.themes[f.stepId] = f.list.filter(x => x.id !== themeId);
  for (const n of s.notes) if (n.theme === themeId) n.theme = '';
  s.updatedAt = now;
  return true;
}

// Retire les thèmes qui ne contiennent aucun post-it ; renvoie leur nombre.
function pruneEmptyThemes(s, now = L.nowISO()) {
  let removed = 0;
  for (const [stepId, list] of Object.entries(s.themes || {})) {
    const keep = list.filter(t => s.notes.some(n => n.theme === t.id));
    removed += list.length - keep.length;
    s.themes[stepId] = keep;
  }
  if (removed) s.updatedAt = now;
  return removed;
}

// À appeler après un changement d'étapes : plus d'étape de regroupement, plus de thèmes ni de rattachements.
function cleanAfterStepsChange(s) {
  s.themes = s.themes || {};
  const linked = new Set(s.steps.filter(x => x.kind === 'group').map(x => x.source));
  for (const id of Object.keys(s.themes)) if (!linked.has(id)) delete s.themes[id];
  for (const n of s.notes) if (n.theme && !themesOf(s, n.stepId).some(t => t.id === n.theme)) n.theme = '';
}

module.exports = { MAX_THEMES, MAX_NAME, themesOf, addTheme, renameTheme, removeTheme, pruneEmptyThemes, cleanAfterStepsChange };
