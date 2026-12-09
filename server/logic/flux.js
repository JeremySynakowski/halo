'use strict';
// Flux de l'équipe : vélocité, burndown, débit, âge et cycle time, WIP.

const KB = require('../kanban');
const { isSubtaskType, shownType, visible, isDone, isSprintZero } = require('./sprint');
const { workdaysSince, workdaysSpan } = require('./temps');

// Vélocité de l'équipe : points terminés (en fin de sprint) / jours ouvrés, sur les 3 derniers sprints terminés, hors « Sprint 0 » ;
// un sprint à 0 point terminé est pris en compte. samples : [{ name?, start, end, points }]. Renvoie { perDay, perSprint, sprints } ou null.
function teamVelocity(samples) {
  const used = (samples || []).filter(x => x.start && x.end && typeof x.points === 'number' && !isSprintZero(x.name)).sort((a, b) => (a.end < b.end ? 1 : -1)).slice(0, 3);
  if (!used.length) return null;
  const points = used.reduce((n, x) => n + x.points, 0);
  const days = used.reduce((n, x) => n + Math.max(1, workdaysSince(x.start, x.end) + 1), 0);
  // Fourchette, comme Prism : points du sprint le plus productif et du plus lent, ramenés au jour ouvré par la durée MOYENNE d'un
  // sprint (et non la durée propre à chaque sprint, qui creuserait l'écart si les sprints n'ont pas la même durée). Bornée à
  // la moitié et au double de la moyenne : un sprint atypique (presque vide, ou exceptionnel) ne doit pas étirer les dates à l'infini.
  const avgDays = days / used.length, avgSprint = points / used.length;
  const pts = used.map(x => x.points);
  const lowPts = Math.max(Math.min(...pts), avgSprint / 2), highPts = Math.min(Math.max(...pts), avgSprint * 2);
  const round = x => Math.round(10 * x) / 10;
  return { perDay: points / days, perSprint: round(avgSprint), sprints: used.length,
    perDayHigh: highPts / avgDays, perDayLow: lowPts / avgDays, perSprintHigh: round(highPts), perSprintLow: round(lowPts) };
}

// Burndown du sprint en story points : points restants à la fin de chaque jour ouvré du sprint (jusqu'à aujourd'hui),
// face à la droite idéale (total → 0 entre le début et la fin du sprint). Périmètre : tickets du sprint hors
// sous-tâches et hors tickets sortis du sprint, avec leur estimation actuelle (le périmètre est donc supposé constant :
// un ticket ajouté en cours de sprint compte dès le premier jour). Un ticket clos avant le début compte comme terminé
// dès le premier jour. Renvoie null sans dates de sprint ni point estimé, et pour une période Kanban.
// Renvoie { total, remaining, unestimated, days: [{ date, ideal, remaining (null après aujourd'hui) }] }.
function burndown(subjects, sprint, today) {
  if (!sprint || sprint.kanban || !sprint.start || !sprint.end || sprint.end < sprint.start) return null;
  const inScope = (subjects || []).filter(s => s.jiraKey && !isSubtaskType(s.jiraType) && s.status !== 'hors_sprint' && s.status !== 'archive');
  const estimated = inScope.filter(s => typeof s.jiraPoints === 'number');
  const total = estimated.reduce((n, s) => n + s.jiraPoints, 0);
  if (total <= 0) return null;
  const dates = [];
  for (const d = new Date(sprint.start + 'T12:00:00Z'), e = new Date(sprint.end + 'T12:00:00Z'); d <= e; d.setUTCDate(d.getUTCDate() + 1)) {
    if (d.getUTCDay() % 6 !== 0) dates.push(d.toISOString().slice(0, 10));
  }
  if (!dates.length) return null;
  const doneAt = date => estimated.reduce((n, s) => n + (s.jiraDone && (s.jiraClosedAt || '') <= date ? s.jiraPoints : 0), 0);
  const steps = Math.max(1, dates.length - 1);
  const days = dates.map((date, i) => ({
    date,
    ideal: Math.round(10 * total * (1 - i / steps)) / 10,
    remaining: date <= today ? total - doneAt(date) : null,
  }));
  return { total, remaining: total - doneAt(today), unestimated: inScope.length - estimated.length, days };
}

// Débit d'une équipe Kanban pour la période affichée (tickets terminés par semaine, voir kanban.js) ; null sinon.
function teamThroughput(t, today) {
  return t && t.sprint && t.sprint.kanban && Array.isArray(t.throughputDone) ? KB.throughput(t.throughputDone, t.sprint, today, (KB.clean(t.kanban) || {}).start) : null;
}

// Ticket qui stagne : statut « en cours » (catégorie Jira) inchangé depuis au moins `days` jours ouvrés.
// Renvoie le nombre de jours, ou 0. Les sujets terminés, manuels ou à faire ne stagnent pas.
function stalledDays(s, today, days) {
  if (!days || !s.jiraKey || isDone(s) || s.jiraStatusCategory !== 'indeterminate') return 0;
  const n = workdaysSince(s.jiraStatusSince, today);
  return n >= days ? n : 0;
}

// Âge d'un ticket en cours (équipe Kanban) : jours ouvrés depuis le début du travail (premier passage « en cours »
// dans Jira), jour de début compris. null pour un ticket à faire, terminé ou créé à la main. Avant la synchronisation
// qui lit cette date, repli sur l'entrée dans le statut actuel (âge minimum).
function ageDays(s, today) {
  if (!s.jiraKey || isDone(s) || s.jiraStatusCategory !== 'indeterminate') return null;
  const since = s.jiraStartedAt || s.jiraStatusSince;
  return since && since <= today ? workdaysSpan(since, today) : null;
}

// Cycle time (équipe Kanban) : tickets terminés entre `from` et `to` (AAAA-MM-JJ, bornes incluses), avec leur durée
// en jours ouvrés du début du travail à la fin, bornes comprises. Les tickets jamais passés « en cours » (terminés
// directement) et les sous-tâches ne comptent pas. Du plus long au plus court.
function cycleTimes(t, from, to) {
  return (t.subjects || []).filter(s => s.jiraKey && s.status !== 'archive' && shownType(s, t) && !isSubtaskType(s.jiraType)
      && s.jiraDone && s.jiraClosedAt >= from && s.jiraClosedAt <= to && s.jiraStartedAt && s.jiraStartedAt <= s.jiraClosedAt)
    .map(s => ({ id: s.id, key: s.jiraKey, title: s.title, startedAt: s.jiraStartedAt, closedAt: s.jiraClosedAt, days: workdaysSpan(s.jiraStartedAt, s.jiraClosedAt) }))
    .sort((a, b) => b.days - a.days || (a.key < b.key ? -1 : 1));
}

// Résumé d'une série de cycle times : nombre, moyenne, médiane, 85e centile (85 % des tickets finis en autant de jours
// ou moins), minimum et maximum ; null si la série est vide.
function cycleStats(items) {
  const v = items.map(x => x.days).sort((a, b) => a - b);
  if (!v.length) return null;
  const pct = p => v[Math.min(v.length - 1, Math.ceil(p * v.length) - 1)];
  return { count: v.length, avg: Math.round(10 * v.reduce((n, x) => n + x, 0) / v.length) / 10, median: pct(0.5), p85: pct(0.85), min: v[0], max: v[v.length - 1] };
}

// Cycle time d'une période Kanban : ses tickets terminés, et la référence des KB.HISTORY semaines qui la précèdent
// (sans remonter avant le début du suivi de l'équipe). { period: { stats, items }, ref: stats|null } ou null.
function periodCycle(t, period, today) {
  if (!t || !period || !period.kanban) return null;
  const last = today < period.end ? today : period.end;
  const items = cycleTimes(t, period.start, last);
  const cfg = KB.clean(t.kanban);
  let from = KB.throughputFrom(period);
  if (cfg && cfg.start > from) from = cfg.start;
  const x = new Date(period.start + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() - 1);
  const before = x.toISOString().slice(0, 10);   // veille du début de la période
  return { period: { stats: cycleStats(items), items }, ref: from <= before ? cycleStats(cycleTimes(t, from, before)) : null };
}

// Cycle time de la période affichée d'une équipe Kanban ; null pour une équipe Scrum.
const teamCycle = (t, today) => (t && t.sprint && t.sprint.kanban ? periodCycle(t, t.sprint, today) : null);

// Seuil au-delà duquel un ticket en cours « vieillit » (jours ouvrés) : le 85e centile du cycle time habituel quand
// au moins 5 tickets le fondent, sinon le double de l'âge moyen du travail en cours (au moins 5 jours).
function agingLimit(cycle, avgAge, count) {
  const ref = cycle && cycle.ref;
  if (ref && ref.count >= 5) return { days: ref.p85, from: 'p85' };
  return avgAge != null && count > 1 ? { days: Math.max(4, Math.floor(2 * avgAge)), from: 'avg' } : null;
}

// Travail en cours d'une équipe Kanban : tickets affichés au tableau, au statut « en cours » dans Jira.
// Renvoie { count, byStatus: [{ status, count }], avgAge, maxAge, items: [{ id, key, title, status, since, age }] }
// (items : du plus ancien au plus récent), ou null pour une équipe Scrum.
function teamWip(t, today, cycle = teamCycle(t, today)) {
  if (!t || !t.sprint || !t.sprint.kanban) return null;
  const items = (t.subjects || []).filter(s => s.status === 'actif' && visible(s, t))
    .map(s => ({ s, age: ageDays(s, today) })).filter(x => x.age != null)
    .map(({ s, age }) => ({ id: s.id, key: s.jiraKey, title: s.title, status: s.jiraStatus || '', since: s.jiraStartedAt || s.jiraStatusSince, age }))
    .sort((a, b) => b.age - a.age || (a.key < b.key ? -1 : 1));
  const byStatus = new Map();
  for (const x of items) byStatus.set(x.status, (byStatus.get(x.status) || 0) + 1);
  const ages = items.map(x => x.age);
  const avgAge = ages.length ? Math.round(10 * ages.reduce((n, x) => n + x, 0) / ages.length) / 10 : null;
  const limit = agingLimit(cycle, avgAge, items.length);
  for (const x of items) x.old = !!limit && x.age > limit.days;
  return { count: items.length, byStatus: [...byStatus].map(([status, count]) => ({ status, count })), avgAge, maxAge: ages.length ? ages[0] : null, limit, items };
}

module.exports = { teamVelocity, burndown, teamThroughput, stalledDays, ageDays, cycleTimes, cycleStats, periodCycle, teamCycle, teamWip };
