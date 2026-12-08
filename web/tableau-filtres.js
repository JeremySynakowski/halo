'use strict';

// Fonctions pures du tableau : catégorie et rang des sujets, statuts, filtres, tri et imbrication des sous-tâches.
// Sans DOM ni rendu : testables via server/test/front-*.test.js. Lit l'état `S` (app.js), `GRAV` et `ticketKind` (socle) au moment des appels seulement.
// Ses fonctions (isDone, isIgnored, closedInJira…) servent aussi à accueil.js, synthese.js et bilan.js : à garder chargé avant tous les écrans.

// Catégorie de ticket : 'us', 'bug', ou 'autre' (types ajoutés à la main, sujets manuels).
function kind(s) { const k = ticketKind(s.jiraType); return k === 'us' || k === 'bug' ? k : 'autre'; }
function keyNum(s) { const m = /-(\d+)$/.exec(s.jiraKey || ''); return m ? Number(m[1]) : 0; }

// Ordre de priorité Jira (Rank du board) ; les sujets sans rang (créés à la main) viennent ensuite.
function byJiraRank(x, y) {
  const rx = x.rank ?? Infinity, ry = y.rank ?? Infinity;
  return rx !== ry ? rx - ry : x.title.localeCompare(y.title);
}

// Terminé dans l'outil ou dans Jira (statut de la catégorie « Terminé »).
function isDone(s) { return s.status === 'termine' || !!s.jiraDone || !!s.done || !!s.doneByParent; }
// Un ticket clos au statut Jira « Ignoré » s'affiche « Ignoré » ; sinon « Terminé ».
function isIgnored(status) { return /ignor/i.test(status || ''); }

// Ticket clos dans Jira : statut « Terminé(e) » ou « Ignoré », ou tout statut de la catégorie « Terminé ».
// Ces sujets sont masqués du tableau (ils restent dans l'historique).
// Une sous-tâche dont le ticket parent est terminé l'est aussi (doneByParent), même restée ouverte dans Jira.
function closedInJira(s) { return !!s.jiraDone || !!s.doneByParent || /termin|ignor/i.test(s.jiraStatus || ''); }

// Sujets du tableau avant les filtres de météo, de statut et de type.
// Les tickets clos dans Jira et ceux sortis du sprint sont masqués tant qu'on ne demande pas à les voir.
function boardSubjects(a) {
  return a.subjects.filter(s => (s.status === 'actif' || s.status === 'termine' || (s.status === 'hors_sprint' && S.showOut))
    && (S.showClosed || !closedInJira(s)));
}

// Statuts Jira dans l'ordre du flux : à faire, en cours, terminé (catégorie Jira), puis par nom.
const CAT_ORDER = { new: 0, indeterminate: 1, done: 2 };
function statusList(subjects) {
  const m = new Map();
  for (const s of subjects) {
    if (!s.jiraStatus) continue;
    const e = m.get(s.jiraStatus) || { name: s.jiraStatus, cat: CAT_ORDER[s.jiraStatusCategory] ?? (closedInJira(s) ? 2 : 1), count: 0 };
    e.count++;
    m.set(s.jiraStatus, e);
  }
  return [...m.values()].sort((x, y) => (x.cat - y.cat) || x.name.localeCompare(y.name));
}

// Place chaque sous-tâche juste sous son ticket parent lorsque celui-ci est dans la liste.
function nestChildren(list) {
  const keys = new Set(list.map(s => s.jiraKey).filter(Boolean));
  const kids = new Map();
  const top = [];
  for (const s of list) {
    if (s.jiraParent && keys.has(s.jiraParent)) kids.set(s.jiraParent, [...(kids.get(s.jiraParent) || []), s]);
    else top.push(s);
  }
  const out = [];
  const add = s => { out.push(s); for (const k of kids.get(s.jiraKey) || []) add(k); };
  top.forEach(add);
  return out;
}

function visibleSubjects(a) {
  return nestChildren(sortSubjects(filterSubjects(a)));
}

// Statut qui place un sujet : celui de son ancêtre le plus haut présent dans la liste, pour qu'une sous-tâche
// suive son ticket parent dans le filtre et le regroupement par statut, quel que soit son propre statut.
function placingStatus(s, byKey) {
  let x = s;
  for (let i = 0; i < 5 && x.jiraParent && byKey.has(x.jiraParent); i++) x = byKey.get(x.jiraParent);
  return x.jiraStatus;
}

function filterSubjects(a) {
  let list = boardSubjects(a);
  if (S.statusFilter) {
    const byKey = new Map(list.filter(s => s.jiraKey).map(s => [s.jiraKey, s]));
    list = list.filter(s => placingStatus(s, byKey) === S.statusFilter);
  }
  if (S.filter === 'alerte') list = list.filter(s => (s.alerts || []).some(x => !x.resolvedAt));
  else if (S.filter) list = list.filter(s => s.weather === S.filter);
  if (S.typeFilter) list = list.filter(s => kind(s) === S.typeFilter);
  return list;
}

function sortSubjects(list) {
  const byWeather = (x, y) => (isDone(x) - isDone(y)) || (GRAV[x.weather] - GRAV[y.weather]) || (x.status === 'hors_sprint') - (y.status === 'hors_sprint') || x.title.localeCompare(y.title);
  if (S.sort === 'meteo') return list.sort(byWeather);
  if (S.sort === 'jira') return list.sort(byJiraRank);
  // Classement par type : le type choisi en premier, puis les autres ; dans chaque groupe, du ticket le plus récent au plus ancien.
  const rank = S.sort === 'bug' ? { bug: 0, us: 1, autre: 2 } : { us: 0, bug: 1, autre: 2 };
  return list.sort((x, y) => (rank[kind(x)] - rank[kind(y)]) || (keyNum(y) - keyNum(x)) || byWeather(x, y));
}
