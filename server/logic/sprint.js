'use strict';
// Sprint affiché : tickets visibles, historique des changements, import de la synchronisation Jira, but du sprint.

const { stableID } = require('./base');
const { dateStr, nowISO } = require('./temps');

// rollover remet à zéro les saisies du daily au premier accès d'une nouvelle journée (SUJ-09, MEP-12).
function rollover(t, now = new Date()) {
  const today = dateStr(now);
  if (t.daily && t.daily.date === today) return false;
  for (const s of t.subjects || []) {
    if (s.dailyObjective) s.prevDailyObjective = s.dailyObjective;
    s.dailyObjective = '';
  }
  t.daily = { date: today, personal: {}, absent: {}, keyPoints: '' };
  return true;
}

// inSprint : le sujet appartient-il au sprint affiché ? Les sujets manuels sans sprint sont toujours visibles.
function inSprint(s, t) {
  if (!s.sprintIds || s.sprintIds.length === 0) return true;
  if (!t.sprint) return false;
  return s.sprintIds.includes(t.sprint.id);
}

// isDefaultType reconnaît les user stories et les bugs, quelle que soit la langue de l'instance Jira.
function isDefaultType(name) {
  const n = String(name || '').toLowerCase();
  return ['story', 'récit', 'recit', 'histoire', 'bug', 'bogue', 'anomalie'].some(k => n.includes(k));
}

// Les sous-tâches s'affichent au tableau mais pas dans la photo du jour ni dans l'historique.
const isSubtaskType = type => /sous[- ]?t[âa]che|sub[- ]?task/i.test(type || '');

// shownType : le sujet est-il d'un type affiché pour l'équipe ? Par défaut, les user stories et les bugs.
// Les sujets créés à la main sont toujours affichés.
function shownType(s, t) {
  if (!s.jiraKey) return true;
  if (!t.issueTypes || t.issueTypes.length === 0) return isDefaultType(s.jiraType);
  return t.issueTypes.some(ty => ty.toLowerCase() === String(s.jiraType || '').toLowerCase());
}

// visible : le sujet apparaît-il sur le tableau et dans la photo du jour ?
const visible = (s, t) => inSprint(s, t) && shownType(s, t);

function addSprint(s, id) {
  s.sprintIds = s.sprintIds || [];
  if (!s.sprintIds.includes(id)) s.sprintIds.push(id);
}

function record(s, field, from, to, at = nowISO()) {
  if ((from || '') === (to || '')) return;
  s.history = s.history || [];
  s.history.push({ at, field, from: from || '', to: to || '' });
}

const openAlerts = s => (s.alerts || []).filter(a => !a.resolvedAt);

// Un sujet est terminé s'il a été marqué comme tel dans l'outil, si son ticket est terminé dans Jira, ou
// (sous-tâche) si son ticket parent est terminé (doneByParent, calculé à l'affichage).
const isDone = s => s.status === 'termine' || !!s.jiraDone || !!s.doneByParent;

// Une sous-tâche est considérée terminée dès que son ticket parent l'est, même si elle est restée ouverte dans
// Jira (oubli fréquent). `byKey` : sujets de l'équipe par clé Jira.
function doneByParent(s, byKey) {
  if (!isSubtaskType(s.jiraType) || isDone(s)) return false;
  const p = byKey.get(s.jiraParent);
  return !!p && isDone(p);
}

// applySync intègre le sprint affiché et ses tickets ; renvoie les assignés absents de la liste des membres (MEP-02).
function applySync(t, jiraURL, sprint, issues, now = nowISO()) {
  t.sprint = sprint;
  t.lastSync = now;
  t.lastSyncError = '';
  if (!sprint) return [];
  if (sprint.state === 'active' && !sprint.kanban) importSprintGoal(t, sprint, now);
  t.subjects = t.subjects || [];
  const byKey = new Map(t.subjects.filter(s => s.jiraKey).map(s => [s.jiraKey, s]));
  const seen = new Set();
  const base = String(jiraURL).replace(/\/+$/, '');
  issues.forEach((is, rank) => {
    seen.add(is.key);
    let s = byKey.get(is.key);
    if (!s) {
      // Kanban : pas de date cible par défaut (la fin de la période n'engage pas le ticket).
      const target = is.dueDate || (sprint.kanban ? '' : sprint.end);
      s = { id: stableID('sujet', t.id || '', is.key), jiraKey: is.key, title: '', objective: '', owner: '', weather: 'soleil', weatherComment: '',
        dailyObjective: '', prevDailyObjective: '', status: 'actif', targetDate: target, initialTargetDate: target,
        sprintIds: [], revisions: [], alerts: [], history: [], createdAt: now };
      t.subjects.push(s);
    }
    addSprint(s, sprint.id);
    s.rank = rank; // position dans l'ordre de priorité Jira du sprint
    s.jiraUrl = `${base}/browse/${is.key}`;
    s.jiraStatus = is.status;
    s.jiraStatusCategory = is.statusCategory || '';
    s.jiraParent = is.parent || ''; // ticket parent (sous-tâche, ou story rattachée à une epic)
    s.jiraFlagged = !!is.flagged;
    s.jiraLabels = is.labels || []; // étiquettes Jira du ticket
    s.jiraPoints = is.points ?? null; // estimation en story points
    s.jiraEpic = is.epic ? { key: is.epic.key, summary: is.epic.summary || '', url: `${base}/browse/${is.epic.key}` } : null;
    s.jiraStatusSince = is.statusSince || '';
    s.jiraStartedAt = is.startedAt || '';   // début du travail (premier passage « en cours »), Kanban
    s.jiraCreatedAt = is.createdAt || '';   // création du ticket : début du lead time
    s.jiraTransitions = is.transitions || [];
    s.jiraType = is.type;
    s.jiraDone = !!is.done; // statut de la catégorie « Terminé » dans Jira
    s.jiraClosedAt = is.done ? is.closedAt || '' : '';
    if (s.title) record(s, 'titre', s.title, is.summary, now);
    s.title = is.summary;
    if (is.assignee) {
      if (s.owner) record(s, 'responsable', s.owner, is.assignee, now);
      s.owner = is.assignee;
    }
    if (s.status === 'hors_sprint') s.status = 'actif';
  });
  for (const s of t.subjects) {
    if (s.jiraKey && !seen.has(s.jiraKey) && s.status === 'actif' && inSprint(s, t)) {
      s.status = 'hors_sprint';
      record(s, 'statut', 'actif', 'hors_sprint', now);
    }
  }
  const known = new Set((t.members || []).map(m => m.name.toLowerCase()));
  const missing = [];
  for (const is of issues) {
    const n = is.assignee;
    if (n && !known.has(n.toLowerCase())) { known.add(n.toLowerCase()); missing.push(n); }
  }
  return missing;
}

// Lignes de l'objectif de sprint Jira : une ligne = un objectif, puces et numéros retirés, doublons écartés.
function goalLines(goal) {
  const seen = new Set();
  return String(goal || '').split(/\r?\n/).map(l => l.replace(/^\s*(?:[-*•–]|\d+[.)])\s*/, '').trim())
    .filter(l => l && !seen.has(l.toLowerCase()) && seen.add(l.toLowerCase()));
}

// importSprintGoal alimente les objectifs de l'équipe avec l'objectif du sprint actif saisi dans Jira.
// Les objectifs importés d'un sprint précédent sont retirés (ils restent dans les photos et l'historique) ;
// une ligne retirée dans Jira supprime son objectif s'il n'a pas été touché dans l'outil, sinon elle est signalée.
// Les objectifs créés à la main ne sont jamais modifiés.
function importSprintGoal(t, sprint, now = nowISO()) {
  const lines = goalLines(sprint.goal);
  t.objectives = (t.objectives || []).filter(o => !o.jiraSprintId || o.jiraSprintId === sprint.id);
  const touched = o => o.achievedAt || o.missedAt || (o.comments || []).length || (o.history || []).length || o.weather !== o.initialWeather || o.title !== o.jiraGoal;
  t.objectives = t.objectives.filter(o => !o.jiraSprintId || lines.includes(o.jiraGoal) || touched(o));
  for (const o of t.objectives) {
    if (!o.jiraSprintId) continue;
    o.jiraGoalRemoved = !lines.includes(o.jiraGoal);
    if (o.dueAuto && sprint.end && o.dueDate !== sprint.end) o.dueDate = sprint.end; // fin de sprint déplacée dans Jira
  }
  for (const line of lines) {
    if (t.objectives.some(o => o.jiraSprintId === sprint.id && o.jiraGoal === line)) continue;
    t.objectives.push({ id: stableID('objectif', t.id || '', sprint.id, line), title: line, weather: 'soleil', initialWeather: 'soleil', dueDate: sprint.end || '', dueAuto: true,
      createdAt: now, history: [], comments: [], jiraSprintId: sprint.id, jiraGoal: line });
  }
}

// Mouvement de statut Jira d'un sujet depuis un instant (ISO) : premier statut quitté → statut actuel, avec le
// nombre de changements et la date du dernier ; null s'il n'a pas changé de statut depuis.
function moveSince(s, since) {
  const ts = (s.jiraTransitions || []).filter(x => Date.parse(x.at) > Date.parse(since));
  if (!ts.length || ts[0].from === ts[ts.length - 1].to) return null;
  return { from: ts[0].from, to: ts[ts.length - 1].to, count: ts.length, at: ts[ts.length - 1].at };
}

// « Sprint 0 » (cadrage, sans livraison) : écarté de la vélocité, contrairement à un autre sprint terminé à 0 point, qui compte.
const isSprintZero = name => /\bsprint\s*0\b/i.test(name || '');

module.exports = { rollover, inSprint, isDefaultType, isSubtaskType, shownType, visible, addSprint, record, openAlerts, isDone, doneByParent, applySync, goalLines, importSprintGoal, moveSince, isSprintZero };
