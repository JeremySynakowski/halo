'use strict';
// Objectifs de sprint et évolution de la météo.

const { validWeather, gravity } = require('./base');

// Évolution de la météo d'un objectif par rapport à une météo précédente : up (amélioration), down, same.
function evolution(weather, prevWeather) {
  if (!prevWeather || !validWeather(prevWeather)) return 'same';
  const d = gravity(weather) - gravity(prevWeather);
  return d > 0 ? 'up' : d < 0 ? 'down' : 'same';
}

// Évolution d'un objectif. Point de départ : la dernière photo d'un jour précédent qui contient l'objectif,
// sinon sa création. Si sa météo a changé depuis, l'évolution reflète le DERNIER changement
// (Orage → Brouillard donne ▲ même après un Nuage → Orage) ; sinon elle compare à la météo de départ.
// Renvoie { ref, evolution, source } avec source = 'change' | 'photo' | 'creation'.
function objectiveEvolution(o, prev) {
  const inPrev = prev && (prev.objectives || []).find(x => x.id === o.id);
  const since = inPrev ? new Date(prev.takenAt) : new Date(o.createdAt || 0);
  const changes = (o.history || []).filter(h => h.field === 'météo' && h.at && new Date(h.at) > since);
  if (changes.length) {
    const last = changes[changes.length - 1];
    return { ref: last.from, evolution: evolution(o.weather, last.from), source: 'change' };
  }
  let ref;
  if (inPrev) ref = inPrev.weather;
  else if (o.initialWeather) ref = o.initialWeather;
  else { const first = (o.history || []).find(h => h.field === 'météo'); ref = first ? first.from : o.weather; }
  return { ref, evolution: evolution(o.weather, ref), source: inPrev ? 'photo' : 'creation' };
}

// Ticket Jira d'un objectif ou d'un impediment (clé, libellé, type) : repris du sujet du tableau si l'élément ne les a pas.
function ticketInfo(t, key, x) {
  if (!key) return {};
  const s = (t.subjects || []).find(y => y.jiraKey === key);
  return { jiraKey: key, jiraSummary: x.jiraSummary || (s && s.title) || '', jiraType: x.jiraType || (s && s.jiraType) || '' };
}

// Objectifs de l'équipe figés dans la photo, avec leur évolution depuis la photo précédente.
function objectivesSnapshot(t, prev) {
  const today = t.daily && t.daily.date;
  return (t.objectives || []).map(o => ({ ...objectiveSnap(o, prev), id: o.id, title: o.title, weather: o.weather, dueDate: o.dueDate || '',
    comment: objectiveComment(o, today), achieved: !!o.achievedAt, achievedAt: o.achievedAt || '', missed: !!o.missedAt, missedAt: o.missedAt || '', sprintGoal: !!o.jiraSprintId, ...ticketInfo(t, o.jiraKey, o),
  }));
}

function objectiveSnap(o, prev) {
  const e = objectiveEvolution(o, prev);
  return { prevWeather: e.ref, evolution: e.evolution };
}

// Commentaire d'un objectif pour une date donnée (un commentaire par jour).
function objectiveComment(o, date) {
  const c = (o.comments || []).find(x => x.date === date);
  return c ? c.text : '';
}

const subjectLabel = s => (s.jiraKey ? `${s.jiraKey} ${s.title}` : s.title);

module.exports = { evolution, objectiveEvolution, objectivesSnapshot, objectiveComment, subjectLabel, ticketInfo };
