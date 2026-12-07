'use strict';
// Équipes Kanban (board sans sprints) : le temps est découpé en périodes de N semaines, qui tiennent lieu de sprint
// pour le tableau, la photo du jour, l'historique, la rétrospective et les tendances. Pas de burndown ni de vélocité :
// le débit (tickets terminés par semaine) en tient lieu.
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

// Débit (à la place du burndown) : tickets terminés par semaine, sur les HISTORY semaines complètes qui précèdent la
// semaine de référence (celle d'aujourd'hui pour la période en cours, sa dernière semaine pour une période passée).
const HISTORY = 8;
const isWorkday = s => parse(s).getUTCDay() % 6 !== 0;
const workdays = (from, to) => { let n = 0; for (let d = from; d <= to; d = addDays(d, 1)) if (isWorkday(d)) n++; return n; };

// Premier jour des tickets terminés à lire dans Jira pour la période : lundi, HISTORY semaines avant sa première semaine.
const throughputFrom = period => addDays(monday(period.start), -7 * HISTORY);

// done : [{ key, closedAt: AAAA-MM-JJ }] (tickets terminés, hors sous-tâches, depuis throughputFrom(période)).
// since : premier jour suivi de l'équipe (début de sa première période) ; les semaines d'avant ne sont pas montrées.
// Renvoie { weeks: [{ start, count, current, inPeriod }], avg, low, high, sample, periodDone, expected, daysLeft } ou null.
//  - avg / low / high : moyenne, minimum et maximum des semaines complètes de l'historique (avant la semaine de référence),
//    null tant qu'aucune semaine complète n'a été mesurée ;
//  - expected : à ce rythme, tickets terminés à la fin de la période (période en cours avec un historique seulement).
function throughput(done, period, today, since = '') {
  if (!Array.isArray(done) || !period || !period.start || !period.end) return null;
  const ref = monday(today < period.end ? today : period.end);
  const count = (from, to) => done.filter(x => x.closedAt >= from && x.closedAt <= to).length;
  const weeks = [];
  const first = since ? monday(since) : '';
  for (let i = HISTORY; i >= 0; i--) {
    const start = addDays(ref, -7 * i), end = addDays(start, 6);
    if (i && start < first) continue;
    weeks.push({ start, count: count(start, end), current: i === 0 && period.state === 'active', inPeriod: end >= period.start && start <= period.end });
  }
  const hist = weeks.slice(0, -1).map(w => w.count);
  const round = x => Math.round(10 * x) / 10;
  const avg = hist.length ? round(hist.reduce((n, x) => n + x, 0) / hist.length) : null;
  const last = today < period.end ? today : period.end;
  const periodDone = count(period.start, last);
  const daysLeft = period.state === 'active' && today < period.end ? workdays(addDays(today, 1), period.end) : 0;
  return { weeks, avg, low: hist.length ? Math.min(...hist) : null, high: hist.length ? Math.max(...hist) : null, sample: hist.length, periodDone, daysLeft,
    expected: period.state === 'active' && avg != null ? Math.round(periodDone + (avg / 5) * daysLeft) : null };
}

module.exports = { WEEKS, HISTORY, defaults, clean, periodAt, periodById, periods, selected, monday, throughput, throughputFrom };
