'use strict';

// Suggestions du Tableau : tickets qui n'avancent plus et epics en retard prévisible, proposés « à évoquer au daily ».
// Utilise le socle (esc, ico, keyBadge, pref…), tableau-filtres.js (isDone, closedInJira) et, au moment des appels,
// epicOf et delayText (tableau.js), S (app.js). Chargé avant tableau.js, qui l'appelle à l'exécution.

// Motif d'alerte suggéré pour un ticket signalé dans Jira ou qui stagne dans un statut « en cours ».
function stallReason(s) {
  const r = [];
  if (s.jiraFlagged) r.push('Signalé (drapeau) dans Jira');
  if (s.stalledDays) r.push(`En « ${s.jiraStatus} » depuis ${s.stalledDays} jour(s) ouvré(s)`);
  return r.join(' · ');
}
// Suggestions écartées pour la journée, mémorisées dans le navigateur.
function ignoredToday() { try { return JSON.parse(pref('ignore.' + S.state.today, '[]')); } catch (e) { return []; } }
function suggestions(a) {
  const ignored = ignoredToday();
  return a.subjects.filter(s => s.status === 'actif' && !isDone(s) && !closedInJira(s) && stallReason(s)
    && !(s.alerts || []).some(x => !x.resolvedAt) && !ignored.includes(s.id));
}
// Epics du tableau en retard prévisible sur leur échéance, non écartées aujourd'hui.
function lateEpics(a) {
  const ignored = ignoredToday();
  const byKey = new Map(a.subjects.filter(s => s.jiraKey).map(s => [s.jiraKey, s]));
  const epics = new Map();
  for (const s of a.subjects) {
    const e = s.status === 'actif' && epicOf(s, byKey);
    if (e && (a.epicProgress || {})[e.key]?.delay && !ignored.includes('epic:' + e.key)) epics.set(e.key, e);
  }
  return [...epics.values()].map(e => ({ ...e, delay: a.epicProgress[e.key].delay }));
}
function suggestionsHTML(list, epics = []) {
  if (!list.length && !epics.length) return '';
  return `<div class="banner suggest"><b>${ico('idea')} À évoquer au daily</b>
    ${list.length ? `<div class="small" style="margin-top:4px">${list.length} ticket(s) n'avancent plus — créez une alerte si besoin :</div>
    <ul>${list.map(s => `<li data-sug="${s.id}">${keyBadge(s.jiraKey, s.jiraType, s.jiraUrl)} ${esc(s.title)} <span class="muted small">· ${esc(stallReason(s))}</span>
      <button class="btn small" data-sug-alert>${ico('warn')}Créer l'alerte</button><button class="btn link small" data-sug-ignore>Ignorer aujourd'hui</button></li>`).join('')}</ul>` : ''}
    ${epics.length ? `<div class="small" style="margin-top:6px">${epics.length} epic(s) en retard prévisible sur leur échéance :</div>
    <ul>${epics.map(e => `<li data-sug-epic="${esc(e.key)}">${keyBadge(e.key, 'Epic', e.url)} ${esc(e.summary)} <span class="muted small">· ${esc(delayText(e.delay, true))}</span>
      <button class="btn link small" data-sug-ignore>Ignorer aujourd'hui</button></li>`).join('')}</ul>` : ''}</div>`;
}

