'use strict';
// Vue d'ensemble des équipes d'un client : une carte par équipe (santé du jour, sprint, suivi, signaux faibles).
// Module pur : lit l'équipe sans la modifier (pas de passage forcé au jour suivant), aucun accès disque ni Jira.

const L = require('./logic');
const SUI = require('./suivi');
const SIG = require('./signaux');

// Sujets du sprint affiché, comme au tableau : dans le sprint, d'un type affiché, hors sous-tâches.
const boardSubjects = t => (t.subjects || []).filter(s => (s.status === 'actif' || s.status === 'termine') && L.visible(s, t) && !L.isSubtaskType(s.jiraType));

function overview(t, now = new Date()) {
  const today = L.dateStr(now);
  const fresh = !!(t.daily && t.daily.date === today);
  const subjects = boardSubjects(t), open = subjects.filter(s => s.status === 'actif' && !L.isDone(s));
  const team = fresh ? L.teamStats(t) : { avg: null, responses: 0, present: (t.members || []).filter(m => m.active).length };
  const photo = (t.photos || []).find(p => p.date === today && !p.replaced) || null;

  let sprint = null;
  if (t.sprint) {
    const tickets = subjects.filter(s => s.jiraKey), bd = L.burndown((t.subjects || []).filter(s => L.inSprint(s, t)), t.sprint, today);
    sprint = {
      name: t.sprint.name, kanban: !!t.sprint.kanban, end: t.sprint.end || '', daysLeft: t.sprint.end && today <= t.sprint.end ? L.daysLeft(now, t.sprint.end) : 0, over: !!t.sprint.end && today > t.sprint.end,
      ticketsDone: tickets.filter(L.isDone).length, tickets: tickets.length,
      points: bd ? { total: bd.total, remaining: bd.remaining } : null,
      throughput: (tp => (tp && tp.avg != null ? { avg: tp.avg } : null))(L.teamThroughput(t, today)),
    };
  }

  const imps = (t.impediments || []).filter(SUI.isOpenImpediment), acts = (t.actions || []).filter(SUI.isOpenAction);
  const sig = SIG.compute(t, today);
  const signals = sig.meteo.length + sig.membre.length + sig.objectifJour.length + sig.objectifsEchus.length + (sig.derive ? 1 : 0);

  return {
    id: t.id, name: L.teamName(t), label: L.teamLabel(t), anomalies: L.anomaliesView(t), lastSync: L.isZeroTime(t.lastSync) ? null : t.lastSync || null, lastSyncError: t.lastSyncError || '',
    health: {
      photoToday: !!photo, avg: photo && photo.team && photo.team.avg != null ? photo.team.avg : team.avg, responses: team.responses, present: team.present,
      orage: open.filter(s => s.weather === 'orage').length, brouillard: open.filter(s => s.weather === 'brouillard').length,
    },
    sprint,
    suivi: {
      impediments: imps.length, staleImpediments: imps.filter(x => SUI.isStaleImpediment(x, today)).length,
      actions: acts.length, lateActions: acts.filter(x => SUI.isLateAction(x, today)).length,
    },
    // Nombres seulement : les noms (membre en orage, par exemple) restent dans « À faire » de l'équipe.
    signals: { count: signals, derive: sig.derive ? sig.derive.pct : null },
  };
}

module.exports = { overview };
