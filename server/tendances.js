'use strict';
// Tendances sur plusieurs sprints : une ligne par sprint ayant des photos du jour, du plus ancien au plus récent.
// Mêmes règles que le tableau « Comparaison » de la rétrospective (météo moyenne, sujets terminés, vélocité), complétées par
// la part de sujets en brouillard ou en orage, les impediments en cours et le ROTI des rétrospectives animées.

const L = require('./logic');

const round = (n, d = 2) => (n == null ? null : Math.round(n * 10 ** d) / 10 ** d);
const mean = xs => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

// Notes de ROTI d'une séance : { étape: { membre: note } } ; la première version stockait un comptage { '1': n … '5': n }.
function rotiScores(session) {
  const out = [];
  for (const cur of Object.values((session && session.roti) || {})) {
    if (!cur || typeof cur !== 'object') continue;
    if ('1' in cur && '5' in cur) { for (const n of [1, 2, 3, 4, 5]) for (let i = 0; i < (Number(cur[n]) || 0); i++) out.push(n); }
    else for (const v of Object.values(cur)) if (Number.isInteger(v) && v >= 1 && v <= 5) out.push(v);
  }
  return out;
}

// t : équipe ; limit : nombre de sprints les plus récents gardés.
function sprintTrends(t, limit = 10) {
  const bySprint = new Map();
  for (const p of (t.photos || []).filter(x => !x.replaced).sort((a, b) => (a.date < b.date ? -1 : 1))) {
    const k = `${p.sprintId}|${p.sprintName}`;
    if (!bySprint.has(k)) bySprint.set(k, { id: p.sprintId, name: p.sprintName, photos: [] });
    bySprint.get(k).photos.push(p);
  }
  const rows = [...bySprint.values()].map(sp => {
    const last = new Map(), avgs = [];
    let subjectDays = 0, badDays = 0;
    for (const p of sp.photos) {
      if (p.team && p.team.avg != null) avgs.push(p.team.avg);
      for (const s of (p.subjects || []).filter(x => !L.isSubtaskType(x.jiraType))) {
        last.set(s.id, s);
        if (!s.done) { subjectDays++; if (s.weather === 'orage' || s.weather === 'brouillard') badDays++; }
      }
    }
    const tracked = last.size, done = [...last.values()].filter(s => s.done).length;
    const lastPhoto = sp.photos[sp.photos.length - 1];
    const imps = (lastPhoto.impediments || []);
    const scores = (t.retroSessions || []).filter(s => s.sprintId === sp.id).flatMap(rotiScores);
    const v = (t.sprintVelocities || {})[sp.id];
    return {
      id: sp.id, name: sp.name, from: sp.photos[0].date, to: lastPhoto.date, photos: sp.photos.length,
      weather: round(mean(avgs)),
      tracked, done, donePct: tracked ? Math.round((100 * done) / tracked) : null,
      velocity: v == null ? null : v,
      badPct: subjectDays ? Math.round((100 * badDays) / subjectDays) : null,
      impediments: imps.length, impedimentsAge: imps.length ? round(mean(imps.map(x => x.ageDays || 0)), 1) : null,
      roti: round(mean(scores)), rotiVotes: scores.length,
    };
  });
  return rows.slice(-Math.max(1, limit));
}

// Sens de l'évolution entre les deux derniers sprints pour lesquels la mesure existe : { value, previous, delta } ou null.
function lastChange(rows, key) {
  const known = rows.filter(r => r[key] != null);
  if (known.length < 2) return null;
  const [previous, value] = [known[known.length - 2][key], known[known.length - 1][key]];
  return { value, previous, delta: round(value - previous) };
}

function trends(t, limit = 10) {
  const sprints = sprintTrends(t, limit);
  const changes = {};
  for (const k of ['weather', 'donePct', 'velocity', 'badPct', 'roti']) changes[k] = lastChange(sprints, k);
  return { sprints, changes };
}

module.exports = { sprintTrends, lastChange, trends, rotiScores };
