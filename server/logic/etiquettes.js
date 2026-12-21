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

module.exports = { knownLabels, classify, anomaliesView };
