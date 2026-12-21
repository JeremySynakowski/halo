'use strict';
// Transformation des réponses Jira en objets Halo : fonctions pures, sans réseau (testables avec des réponses écrites à la main).

const dateOnly = s => (s && s.length >= 10 ? s.slice(0, 10) : s || '');
const toSprint = v => ({ id: v.id, name: v.name, state: v.state || '', start: dateOnly(v.startDate), end: dateOnly(v.endDate), goal: v.goal || '', closedOn: dateOnly(v.completeDate) });

// Changements de statut du changelog, du plus ancien au plus récent (les 20 derniers suffisent pour le daily).
function statusTransitions(changelog) {
  const out = [];
  for (const h of (changelog && changelog.histories) || []) {
    for (const i of h.items || []) if (i.field === 'status' && h.created) out.push({ at: h.created, from: i.fromString || '', to: i.toString || '' });
  }
  return out.sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).slice(-20);
}

// Date d'entrée dans le statut actuel : dernier changement de statut du changelog. Le changelog renvoyé
// peut être tronqué ; la date de changement de catégorie de statut, toujours exacte, sert de minimum.
function statusSince(changelog, categoryChange) {
  let since = categoryChange || '';
  for (const h of (changelog && changelog.histories) || []) {
    if ((h.items || []).some(i => i.field === 'status') && h.created && Date.parse(h.created) > Date.parse(since || 0)) since = h.created;
  }
  return dateOnly(since);
}

// Début du travail (âge et cycle time des équipes Kanban) : premier passage dans un statut de la catégorie « en cours »
// d'après le changelog ; cats : { id ou nom de statut → clé de catégorie }. À défaut (changelog tronqué, catégories
// illisibles), un ticket en cours a commencé à son dernier changement de catégorie ; un ticket terminé ou à faire, jamais.
function startedAt(changelog, cats, f) {
  const cat = i => (cats && (cats[i.to] || cats['n:' + String(i.toString || '').toLowerCase()])) || '';
  const starts = [];
  for (const h of (changelog && changelog.histories) || []) {
    if (h.created && (h.items || []).some(i => i.field === 'status' && cat(i) === 'indeterminate')) starts.push(h.created);
  }
  if (starts.length) return dateOnly(starts.sort((a, b) => Date.parse(a) - Date.parse(b))[0]);
  const current = f && f.status && f.status.statusCategory && f.status.statusCategory.key;
  return current === 'indeterminate' ? dateOnly(f.statuscategorychangedate || '') : '';
}

// Types pris en compte dans l'avancement d'une epic : user stories, bugs et enablers, quelle que soit la langue.
const PROGRESS_TYPES = /story|r[ée]cit|histoire|bug|bogue|anomalie|enabler|habilitant|facilitateur/i;

// changelog (demandé à part) : date du dernier changement de statut ; flagged : drapeau « signalé » du board.
// epic : lien d'epic des projets classiques (API Agile) ; ailleurs, l'epic est le parent de niveau 1.
const ISSUE_FIELDS = 'summary,status,assignee,duedate,issuetype,resolutiondate,statuscategorychangedate,created,parent,flagged,epic,labels';

// Le parent est-il une epic ? Niveau 1 de la hiérarchie Jira, ou à défaut nom du type (epic renommée comprise si le niveau est fourni).
function parentEpic(p) {
  if (!p || !p.key) return null;
  const t = (p.fields && p.fields.issuetype) || {};
  const isEpic = t.hierarchyLevel !== undefined ? t.hierarchyLevel === 1 : /epic|épopée|epopee/i.test(t.name || '');
  return isEpic ? { key: p.key, summary: (p.fields && p.fields.summary) || '' } : null;
}

// Estimation en story points : champ personnalisé dont l'identifiant varie d'une instance à l'autre.
// `field` : un identifiant, ou plusieurs séparés par des virgules (instance à deux champs d'estimation) : le premier renseigné gagne.
function storyPoints(f, field) {
  for (const id of field ? String(field).split(',') : []) {
    const v = f[id];
    if (typeof v === 'number' && isFinite(v)) return v;
  }
  return null;
}

function toIssue(is, pointsField, cats) {
  const f = is.fields || {};
  return {
    points: storyPoints(f, pointsField),
    key: is.key,
    type: (f.issuetype && f.issuetype.name) || '',
    summary: f.summary || '',
    status: (f.status && f.status.name) || '',
    // Catégorie du statut : 'new' (à faire), 'indeterminate' (en cours) ou 'done' (terminé).
    statusCategory: (f.status && f.status.statusCategory && f.status.statusCategory.key) || '',
    parent: (f.parent && f.parent.key) || '',
    flagged: !!f.flagged,
    labels: Array.isArray(f.labels) ? f.labels.filter(x => typeof x === 'string') : [],
    epic: parentEpic(f.parent) || (f.epic && f.epic.key ? { key: f.epic.key, summary: f.epic.summary || f.epic.name || '' } : null),
    statusSince: statusSince(is.changelog, f.statuscategorychangedate),
    startedAt: startedAt(is.changelog, cats, f),
    transitions: statusTransitions(is.changelog),
    done: !!(f.status && f.status.statusCategory && f.status.statusCategory.key === 'done'),
    assignee: (f.assignee && f.assignee.displayName) || '',
    dueDate: f.duedate || '',
    // Date de création du ticket (début du lead time).
    createdAt: dateOnly(f.created || ''),
    // Date de clôture : date de résolution, sinon date du dernier changement de catégorie de statut.
    closedAt: dateOnly(f.resolutiondate || f.statuscategorychangedate || ''),
  };
}

module.exports = { dateOnly, toSprint, toIssue, storyPoints, startedAt, PROGRESS_TYPES, ISSUE_FIELDS };
