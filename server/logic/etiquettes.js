'use strict';
// Étiquettes d'équipe : tickets qui échappent au suivi (aucune étiquette d'équipe connue) ou qui appartiennent à deux équipes.
// Module pur : reçoit les étiquettes lues dans Jira (clé et étiquettes de chaque ticket), aucun accès Jira ni disque.

const { teamLabel, sameLabel } = require('./base');

// Étiquettes d'équipe connues d'un client (celles de ses équipes), sans doublon, casse d'origine conservée.
function knownLabels(client) {
  const out = [];
  for (const t of (client && client.teams) || []) {
    const l = teamLabel(t);
    if (l && !out.some(x => sameLabel(x, l))) out.push(l);
  }
  return out;
}

// Classe les tickets pour l'équipe d'étiquette `own` : `untagged` = tickets sans aucune étiquette d'équipe connue (ignorés mais comptés,
// ils peuvent appartenir à une équipe du client pas encore créée), `doubles` = clés des tickets portant `own` et une autre étiquette connue.
function classify(issues, own, known) {
  let untagged = 0;
  const doubles = [];
  for (const is of issues || []) {
    const mine = known.filter(k => (is.labels || []).some(x => sameLabel(x, k)));
    if (!mine.length) untagged++;
    else if (mine.length > 1 && mine.some(k => sameLabel(k, own))) doubles.push(is.key);
  }
  return { untagged, doubles: doubles.sort() };
}

// Anomalies exposées par l'API : vide (null) pour une équipe sans étiquette ou sans lecture réussie, et dès que l'étiquette ou le
// sprint affiché ont changé depuis la lecture (le résultat d'un autre sprint ne doit pas passer pour celui d'aujourd'hui).
const anomaliesView = t => {
  const a = t && t.anomalies;
  return a && teamLabel(t) && sameLabel(a.label, teamLabel(t)) && String(a.sprintId) === String(t.sprint && t.sprint.id) ? { untagged: a.untagged || 0, doubles: a.doubles || [], at: a.at || '' } : null;
};

// Étiquettes les plus fréquentes des tickets (casse du premier ticket rencontré), hors `exclude` (étiquettes déjà prises) : suggestions de création.
function topLabels(issues, exclude = [], max = 8) {
  const count = new Map();
  for (const is of issues || []) for (const l of new Set((is.labels || []).map(x => String(x)))) {
    if (exclude.some(x => sameLabel(x, l))) continue;
    const k = l.toLowerCase(), cur = count.get(k);
    if (cur) cur.count++; else count.set(k, { label: l, count: 1 });
  }
  return [...count.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)).slice(0, max);
}

// Aperçu d'une étiquette posée sur une équipe existante : sujets du sprint conservés ou retirés à la prochaine synchronisation, tickets ajoutés.
// `survey` : étiquettes de tous les tickets du sprint ; un sujet absent de la lecture (epic, sous-tâche) n'est ni conservé ni retiré.
function previewLabel(subjects, survey, label) {
  const byKey = new Map((survey || []).map(is => [is.key, is]));
  const has = is => (is.labels || []).some(x => sameLabel(x, label));
  const own = new Set(subjects.filter(s => s.jiraKey).map(s => s.jiraKey));
  const kept = [], removed = [];
  for (const k of own) {
    const is = byKey.get(k);
    if (is) (has(is) ? kept : removed).push(k);
  }
  const added = (survey || []).filter(is => has(is) && !own.has(is.key)).map(is => is.key);
  return { kept: kept.sort(), removed: removed.sort(), added: added.sort() };
}

module.exports = { knownLabels, classify, anomaliesView, topLabels, previewLabel };
