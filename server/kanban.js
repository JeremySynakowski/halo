'use strict';
// Équipes Kanban (board sans sprints) : le temps est découpé en périodes de N semaines, qui tiennent lieu de sprint
// pour le tableau, la photo du jour, l'historique, la rétrospective et les tendances. Pas de burndown ni de vélocité.
//
// Réglage de l'équipe : t.kanban = { weeks, start } (start : AAAA-MM-JJ, premier jour de la première période).
// Une période : { id, name, state: 'active' | 'closed' | 'future', start, end, goal: '', kanban: true }.
// Son identifiant est négatif (-AAAAMMJJ du premier jour) : jamais confondu avec un sprint Jira, identique d'un poste à l'autre.

const WEEKS = [1, 2, 3, 4, 6];
const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const parse = s => new Date(s + 'T12:00:00Z');
const addDays = (s, n) => { const d = parse(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const validDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && iso(parse(s)) === s;
const label = s => { const d = parse(s); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`; };

// Lundi de la semaine d'une date.
function monday(s) {
  const d = parse(s);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return iso(d);
}

// Réglage par défaut : périodes de 2 semaines commençant le lundi de la semaine en cours.
const defaults = today => ({ weeks: 2, start: monday(today) });

// Réglage valide ou null.
function clean(cfg) {
  if (!cfg || typeof cfg !== 'object') return null;
  const weeks = Number(cfg.weeks);
  if (!WEEKS.includes(weeks) || !validDate(cfg.start)) return null;
  return { weeks, start: cfg.start };
}

// Dernier jour ouvré de la période (fin affichée et décompte des jours restants).
function lastWorkday(start, weeks) {
  let end = addDays(start, weeks * 7 - 1);
  while (parse(end).getUTCDay() % 6 === 0 && end > start) end = addDays(end, -1);
  return end;
}

function make(start, weeks, today) {
  const end = lastWorkday(start, weeks), next = addDays(start, weeks * 7);
  return { id: -Number(start.replace(/-/g, '')), name: `Période du ${label(start)} au ${label(end)}`,
    state: today >= next ? 'closed' : today < start ? 'future' : 'active', start, end, goal: '', kanban: true };
}

// Période qui contient la date (avant le début du découpage : la première période).
function periodAt(cfg, today) {
  const c = clean(cfg);
  if (!c) return null;
  const len = c.weeks * 7, days = Math.round((parse(today) - parse(c.start)) / 86400000);
  const n = Math.max(0, Math.floor(days / len));
  return make(addDays(c.start, n * len), c.weeks, today);
}

// Période d'identifiant donné, si elle tombe sur le découpage de l'équipe ; sinon null.
function periodById(cfg, id, today) {
  const c = clean(cfg), m = /^-(\d{4})(\d{2})(\d{2})$/.exec(String(id));
  if (!c || !m) return null;
  const start = `${m[1]}-${m[2]}-${m[3]}`;
  if (!validDate(start) || start < c.start) return null;
  const days = Math.round((parse(start) - parse(c.start)) / 86400000);
  return days % (c.weeks * 7) === 0 ? make(start, c.weeks, today) : null;
}

// Période en cours puis les précédentes (au plus `count` en tout), comme la liste des sprints d'un board Scrum.
function periods(cfg, today, count = 10) {
  const cur = periodAt(cfg, today);
  if (!cur) return [];
  const c = clean(cfg), out = [cur];
  for (let s = addDays(cur.start, -c.weeks * 7); out.length < count && s >= c.start; s = addDays(s, -c.weeks * 7)) out.push(make(s, c.weeks, today));
  return out;
}

// Période à afficher : celle choisie (0 = la période en cours).
function selected(cfg, selectedId, today) {
  return (selectedId && periodById(cfg, selectedId, today)) || periodAt(cfg, today);
}

module.exports = { WEEKS, defaults, clean, periodAt, periodById, periods, selected, monday };
