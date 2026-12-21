'use strict';
// Photo du jour et statistiques d'équipe.

const { validWeather, gravity, score, newID, teamName } = require('./base');
const { burndown, teamThroughput } = require('./flux');
const { objectivesSnapshot, subjectLabel, ticketInfo } = require('./objectifs');
const { inSprint, isSubtaskType, visible, openAlerts, isDone, moveSince } = require('./sprint');
const { dateStr, workdaysSince, daysLeft } = require('./temps');

function teamStats(t) {
  const st = { avg: null, counts: {}, responses: 0, present: 0 };
  let sum = 0;
  const d = t.daily || {};
  for (const m of t.members || []) {
    if (!m.active || (d.absent || {})[m.id]) continue;
    st.present++;
    const p = (d.personal || {})[m.id];
    if (p && validWeather(p.weather)) {
      st.responses++;
      st.counts[p.weather] = (st.counts[p.weather] || 0) + 1;
      sum += score(p.weather);
    }
  }
  if (st.responses > 0) st.avg = Math.round((sum / st.responses) * 10) / 10;
  return st;
}

function buildPhoto(c, t, now, syncWarning) {
  const today = dateStr(now);
  const d = t.daily || {};
  const p = {
    id: newID(), date: today, takenAt: now.toISOString(), sprintId: 0, sprintName: '', sprintEnd: '', daysLeft: 0,
    clientName: c.name, teamName: teamName(t), replaced: false, lastSync: t.lastSync || null, syncWarning: syncWarning || '',
    subjects: [], team: teamStats(t), personal: {}, keyPoints: d.keyPoints || '',
    changes: { first: false, prevDate: '', degraded: [], improved: [], revised: [], alertsOpened: [], alertsResolved: [], moved: [], added: [], closed: [], teamAvgPrev: null },
  };
  if (t.sprint) {
    p.sprintId = t.sprint.id; p.sprintName = t.sprint.name; p.sprintEnd = t.sprint.end; p.sprintGoal = t.sprint.goal || '';
    p.daysLeft = daysLeft(now, t.sprint.end);
  } else {
    p.sprintName = 'Hors sprint';
  }
  for (const m of t.members || []) {
    const per = (d.personal || {})[m.id];
    if (per && m.active && !(d.absent || {})[m.id]) p.personal[m.name] = per.weather;
  }
  for (const s of t.subjects || []) {
    if ((s.status !== 'actif' && s.status !== 'termine') || !visible(s, t) || isSubtaskType(s.jiraType)) continue;
    const done = isDone(s);
    p.subjects.push({
      id: s.id, jiraKey: s.jiraKey || '', jiraType: s.jiraType || '', jiraStatus: s.jiraStatus || '', title: s.title,
      epic: s.jiraEpic ? { key: s.jiraEpic.key, summary: s.jiraEpic.summary || '' } : null, owner: s.owner || '', weather: s.weather,
      weatherComment: s.weatherComment || '', objective: s.objective || '', dailyObjective: s.dailyObjective || '',
      targetDate: s.targetDate || '', initialTargetDate: s.initialTargetDate || '', revisionCount: (s.revisions || []).length,
      overdue: !done && !!s.targetDate && s.targetDate < today, openAlerts: openAlerts(s).map(a => a.reason), rank: s.rank ?? null, done,
      closedAt: done ? (s.jiraDone && s.jiraClosedAt) || s.closedAt || '' : '',
      createdAt: s.jiraCreatedAt || '', startedAt: s.jiraStartedAt || '',   // dates Jira : lead time et cycle time des Tendances
    });
  }
  // Tri par gravité ; à météo égale, les sujets avec alerte d'abord ; les sujets terminés en dernier (tri stable).
  p.subjects.sort((a, b) => (a.done - b.done) || (gravity(a.weather) - gravity(b.weather)) || ((b.openAlerts.length > 0) - (a.openAlerts.length > 0)));

  let prev = null;
  for (const ph of t.photos || []) {
    if (!ph.replaced && ph.date < today && (!prev || ph.date > prev.date)) prev = ph;
  }
  p.objectives = objectivesSnapshot(t, prev);
  // Impediments ouverts à cet instant, figés dans la photo : les plus anciens en tête.
  p.impediments = (t.impediments || []).filter(x => !x.resolvedAt)
    .sort((x, y) => (x.openedAt < y.openedAt ? -1 : x.openedAt > y.openedAt ? 1 : 0))
    .map(x => ({ id: x.id, text: x.text, owner: x.owner || '', key: x.key || '', ...ticketInfo(t, x.key, x), openedAt: x.openedAt, ageDays: workdaysSince(x.openedAt, today) }));
  // Burndown et vélocité figés à cet instant (carte de la synthèse).
  p.burndown = t.sprint ? burndown((t.subjects || []).filter(s => inSprint(s, t)), t.sprint, today) : null;
  p.velocity = t.velocity || null;
  p.throughput = teamThroughput(t, today);   // équipe Kanban : débit à la place du burndown
  // Avancement des epics présentes dans la photo, figé à cet instant (barre de la synthèse, progression dans la rétro).
  p.epicProgress = {};
  for (const s of p.subjects) {
    const e = s.epic && (t.epicProgress || {})[s.epic.key];
    if (e && e.total) p.epicProgress[s.epic.key] = { done: e.done, total: e.total, delay: e.delay || null, risk: e.risk || null, onTime: e.onTime || null, forecast: e.forecast && e.forecast.endDate ? { endDate: e.forecast.endDate } : null, pace: e.pace ? { status: e.pace.status, pctTime: e.pace.pctTime, pctDone: e.pace.pctDone } : null };
  }
  if (!prev) { p.changes.first = true; return p; }
  p.changes.prevDate = prev.date;
  p.changes.teamAvgPrev = prev.team ? prev.team.avg ?? null : null;
  const prevByID = new Map((prev.subjects || []).map(s => [s.id, s]));
  for (const s of p.subjects) {
    const old = prevByID.get(s.id);
    if (!old || s.done) continue; // un sujet clos n'a plus de météo ni de date cible à suivre
    const label = subjectLabel(s);
    if (gravity(s.weather) < gravity(old.weather)) p.changes.degraded.push(`${label} : ${old.weather} → ${s.weather}`);
    else if (gravity(s.weather) > gravity(old.weather)) p.changes.improved.push(`${label} : ${old.weather} → ${s.weather}`);
    if (old.targetDate !== s.targetDate) p.changes.revised.push(`${label} : ${old.targetDate} → ${s.targetDate}`);
  }
  const prevTaken = new Date(prev.takenAt);
  // Mouvements Jira depuis la photo précédente : tickets arrivés dans le sprint, terminés, changés de statut.
  const byID = new Map((t.subjects || []).map(s => [s.id, s]));
  for (const s of p.subjects) {
    const old = prevByID.get(s.id), cur = byID.get(s.id) || {};
    const label = subjectLabel(s);
    if (!old) { if (s.jiraKey && new Date(cur.createdAt) > prevTaken) p.changes.added.push(label); continue; }
    if (s.done && !old.done) { p.changes.closed.push(label); continue; }
    const m = !s.done && moveSince(cur, prev.takenAt);
    if (m) p.changes.moved.push(`${label} : ${m.from} → ${m.to}`);
  }
  for (const s of t.subjects || []) {
    if (!visible(s, t)) continue;
    for (const a of s.alerts || []) {
      if (new Date(a.createdAt) > prevTaken) p.changes.alertsOpened.push(`${subjectLabel(s)} : ${a.reason}`);
      if (a.resolvedAt && new Date(a.resolvedAt) > prevTaken) p.changes.alertsResolved.push(`${subjectLabel(s)} : ${a.reason}`);
    }
  }
  return p;
}

module.exports = { teamStats, buildPhoto };
