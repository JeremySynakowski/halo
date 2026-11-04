'use strict';
// Import d'objectifs exportés dans un « PDF des objectifs » d'un autre poste.
// Les objectifs sont rapprochés par identifiant (même objectif réimporté), sinon par libellé.

const L = require('./logic');
const { normName } = require('./tourdetable');

const trim = v => String(v ?? '').trim();
const validDate = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '');

// Nettoie un objectif venu du PDF ; renvoie null s'il est inexploitable.
function clean(o) {
  const title = trim(o && o.title);
  if (!title || !L.validWeather(o.weather) || !validDate(o.dueDate)) return null;
  return {
    id: /^[0-9a-f]{16}$/.test(o.id || '') ? o.id : '',
    title, weather: o.weather, dueDate: o.dueDate,
    initialWeather: L.validWeather(o.initialWeather) ? o.initialWeather : o.weather,
    achievedAt: validDate(o.achievedAt) ? o.achievedAt : '',
    missedAt: validDate(o.missedAt) && !validDate(o.achievedAt) ? o.missedAt : '',
    comments: (Array.isArray(o.comments) ? o.comments : []).filter(c => validDate(c && c.date) && trim(c.text))
      .map(c => ({ date: c.date, text: trim(c.text) })),
  };
}

// Aperçu : pour chaque objectif du PDF, « nouveau », « mise à jour » (avec la liste des changements) ou « identique ».
function planObjectives(t, incoming) {
  const local = t.objectives || [];
  const plan = { items: [], invalid: 0 };
  for (const raw of incoming || []) {
    const o = clean(raw);
    if (!o) { plan.invalid++; continue; }
    const match = (o.id && local.find(x => x.id === o.id)) || local.find(x => normName(x.title) === normName(o.title));
    if (!match) { plan.items.push({ action: 'nouveau', data: o, title: o.title, weather: o.weather, dueDate: o.dueDate }); continue; }
    const changes = [];
    if (match.title !== o.title) changes.push('libellé');
    if (match.weather !== o.weather) changes.push(`météo ${match.weather} → ${o.weather}`);
    if (match.dueDate !== o.dueDate) changes.push('échéance');
    if ((match.achievedAt || '') !== o.achievedAt) changes.push(o.achievedAt ? 'atteint' : 'rouvert');
    if ((match.missedAt || '') !== o.missedAt) changes.push(o.missedAt ? 'non atteint' : 'rouvert')
    const known = new Set((match.comments || []).map(c => c.date));
    const newComments = o.comments.filter(c => !known.has(c.date)).length;
    if (newComments) changes.push(`${newComments} commentaire(s)`);
    plan.items.push({ action: changes.length ? 'mise à jour' : 'identique', targetId: match.id, data: o,
      title: o.title, weather: o.weather, dueDate: o.dueDate, changes });
  }
  return plan;
}

// Applique l'aperçu : crée les nouveaux objectifs, met à jour les autres (les commentaires locaux d'un jour sont conservés).
function applyObjectives(t, plan) {
  t.objectives = t.objectives || [];
  const now = L.nowISO();
  let n = 0;
  for (const it of plan.items) {
    const o = it.data;
    if (it.action === 'nouveau') {
      const id = o.id && !t.objectives.some(x => x.id === o.id) ? o.id : L.newID();
      t.objectives.push({ id, title: o.title, weather: o.weather, initialWeather: o.initialWeather, dueDate: o.dueDate,
        ...(o.achievedAt ? { achievedAt: o.achievedAt } : {}), ...(o.missedAt ? { missedAt: o.missedAt } : {}), createdAt: now, history: [], comments: o.comments, importedAt: now });
      n++;
    } else if (it.action === 'mise à jour') {
      const x = t.objectives.find(y => y.id === it.targetId);
      if (!x) continue;
      x.history = x.history || [];
      if (x.weather !== o.weather) x.history.push({ at: now, field: 'météo', from: x.weather, to: o.weather });
      if (x.dueDate !== o.dueDate) x.history.push({ at: now, field: 'échéance', from: x.dueDate, to: o.dueDate });
      Object.assign(x, { title: o.title, weather: o.weather, dueDate: o.dueDate });
      if (o.achievedAt) x.achievedAt = x.achievedAt || o.achievedAt; else delete x.achievedAt;
      if (o.missedAt) x.missedAt = x.missedAt || o.missedAt; else delete x.missedAt;
      const known = new Set((x.comments || []).map(c => c.date));
      x.comments = (x.comments || []).concat(o.comments.filter(c => !known.has(c.date)));
      x.importedAt = now;
      n++;
    }
  }
  return n;
}

module.exports = { planObjectives, applyObjectives };
