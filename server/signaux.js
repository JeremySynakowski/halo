'use strict';
// Signaux faibles du Scrum Master : ce que l'historique des photos du jour révèle et qu'on ne voit pas à l'œil nu.
// Module pur (pas d'accès disque) : compute(t, today) lit l'équipe et renvoie des données, le texte est composé côté interface.
//
//  - meteo    : sujets en cours en brouillard ou en orage à chacun de leurs N derniers points (photos, puis saisie du jour)
//  - membre   : membres en orage à chacune de leurs N dernières météos personnelles (réservé au Scrum Master)
//  - objectif : objectif du jour repris à l'identique N fois de suite ; objectifs de l'équipe échus et non atteints
//  - derive   : reste à faire au-dessus du reste idéal du burndown de plus de X % du total des points

const L = require('./logic');

// Seuils par équipe (0 = ne pas signaler). Valeurs par défaut reprises à la lecture : aucune migration.
const DEFAULTS = { meteoJours: 3, membreJours: 3, objectifJours: 3, deriveSeuil: 25 };
const LIMITS = { meteoJours: [0, 20], membreJours: [0, 20], objectifJours: [0, 20], deriveSeuil: [0, 100] };
// La dérive n'a de sens qu'une fois le sprint entamé : pas avant le 3ᵉ jour ouvré.
const DERIVE_MIN_DAY = 3;

class InvalidInput extends Error {}

function seuils(t) {
  const s = (t && t.seuils) || {};
  const out = {};
  for (const k of Object.keys(DEFAULTS)) out[k] = Number.isInteger(s[k]) && s[k] >= LIMITS[k][0] && s[k] <= LIMITS[k][1] ? s[k] : DEFAULTS[k];
  return out;
}

// Valide et enregistre les seuils d'une équipe (champs présents dans body seulement).
function setSeuils(t, body) {
  const next = { ...seuils(t) };
  for (const k of Object.keys(DEFAULTS)) {
    if (body[k] === undefined) continue;
    const n = Number(body[k]);
    if (!Number.isInteger(n) || n < LIMITS[k][0] || n > LIMITS[k][1]) throw new InvalidInput('Seuil de signal invalide.');
    next[k] = n;
  }
  t.seuils = next;
  return next;
}

const label = s => (s.jiraKey ? `${s.jiraKey} ${s.title}` : s.title);
const BAD = w => w === 'brouillard' || w === 'orage';
const norm = v => String(v || '').trim().toLowerCase();

// Points dans le temps, du plus ancien au plus récent : les photos non remplacées jusqu'à aujourd'hui, puis la saisie du jour
// quand il n'y a pas encore de photo aujourd'hui.
function timeline(t, today) {
  const photos = (t.photos || []).filter(p => !p.replaced && p.date && p.date <= today).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  // Daily d'un autre jour (équipe non affichée, pas encore passée au jour suivant) : sa saisie n'est pas celle d'aujourd'hui.
  const stale = !!(t.daily && t.daily.date && t.daily.date !== today);
  return { photos, hasToday: photos.some(p => p.date === today) || stale };
}

// Longueur de la série finale de `points` qui vérifient `ok`.
function streak(points, ok) {
  let n = 0;
  for (let i = points.length - 1; i >= 0 && ok(points[i]); i--) n++;
  return n;
}

function meteo(t, today, n) {
  const { photos, hasToday } = timeline(t, today);
  const out = [];
  for (const s of t.subjects || []) {
    if (s.status !== 'actif' || L.isDone(s) || L.isSubtaskType(s.jiraType) || !L.visible(s, t)) continue;
    const pts = photos.map(p => (p.subjects || []).find(x => x.id === s.id) || null);
    if (!hasToday) pts.push({ weather: s.weather });
    const days = streak(pts, x => x && BAD(x.weather));
    if (days >= n) out.push({ id: s.id, label: label(s), weather: s.weather, days });
  }
  return out.sort((a, b) => b.days - a.days || L.gravity(a.weather) - L.gravity(b.weather));
}

function membre(t, today, n) {
  const { photos, hasToday } = timeline(t, today);
  const d = t.daily || {};
  const out = [];
  for (const m of t.members || []) {
    if (!m.active) continue;
    const pts = photos.map(p => (p.personal || {})[m.name] || null);
    if (!hasToday) pts.push((d.absent || {})[m.id] ? null : ((d.personal || {})[m.id] || {}).weather || null);
    const days = streak(pts, w => w === 'orage');
    if (days >= n) out.push({ id: m.id, label: m.name, days });
  }
  return out.sort((a, b) => b.days - a.days);
}

function objectif(t, today, n) {
  const { photos, hasToday } = timeline(t, today);
  const day = [];
  if (n) {
    for (const s of t.subjects || []) {
      if (s.status !== 'actif' || L.isDone(s) || L.isSubtaskType(s.jiraType) || !L.visible(s, t) || !norm(s.dailyObjective)) continue;
      const cur = norm(s.dailyObjective);
      const pts = photos.map(p => norm(((p.subjects || []).find(x => x.id === s.id) || {}).dailyObjective));
      if (!hasToday) pts.push(cur);
      const days = streak(pts, v => v === cur);
      if (days >= n) day.push({ id: s.id, label: label(s), objective: s.dailyObjective.trim(), days });
    }
  }
  day.sort((a, b) => b.days - a.days);
  const late = (t.objectives || []).filter(o => o.dueDate && o.dueDate < today && !o.achievedAt && !o.missedAt)
    .map(o => ({ id: o.id, label: o.title, dueDate: o.dueDate })).sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1));
  return { day, late };
}

function derive(t, today, pct) {
  const sp = t.sprint;
  if (!sp || !sp.start || !sp.end || today > sp.end) return null;
  const bd = L.burndown((t.subjects || []).filter(s => L.inSprint(s, t)), sp, today);
  if (!bd) return null;
  const idx = bd.days.findIndex(x => x.date >= today);
  const cur = idx < 0 ? bd.days.length - 1 : idx;
  if (cur + 1 < DERIVE_MIN_DAY) return null;
  const day = bd.days[cur];
  if (!day || day.remaining == null) return null;
  const excess = day.remaining - day.ideal;
  const share = Math.round(100 * excess / bd.total);
  return share >= pct && excess > 0 ? { pct: share, remaining: day.remaining, ideal: day.ideal, total: bd.total, unestimated: bd.unestimated } : null;
}

// Signaux actifs d'une équipe : { meteo: [], membre: [], objectifJour: [], objectifsEchus: [], derive: null }
function compute(t, today) {
  const s = seuils(t);
  const o = s.objectifJours ? objectif(t, today, s.objectifJours) : { day: [], late: [] };
  return {
    meteo: s.meteoJours ? meteo(t, today, s.meteoJours) : [],
    membre: s.membreJours ? membre(t, today, s.membreJours) : [],
    objectifJour: o.day,
    objectifsEchus: s.objectifJours ? o.late : [],
    derive: s.deriveSeuil ? derive(t, today, s.deriveSeuil) : null,
  };
}

module.exports = { InvalidInput, DEFAULTS, LIMITS, seuils, setSeuils, compute };
