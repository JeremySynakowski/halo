'use strict';
// Double en mémoire de l'accès Jira (server/jira/client.js) : mêmes méthodes, mêmes formes de retour, aucun réseau.
// Se branche dans l'App par l'option `jira` : new App(store, 0, () => {}, synchro, backups, { jira: double.factory }).
// Les sprints et tickets sont donnés dans la forme que Halo manipule (déjà transformée), pas dans celle de l'API REST.

const { JiraError } = require('../../jira');

// Étiquette d'équipe : sans étiquette, tout passe ; avec, seuls les tickets qui la portent (casse ignorée).
const has = (is, label) => !label || (is.labels || []).some(x => String(x).toLowerCase() === String(label).toLowerCase());

class DoubleJira {
  // data : { user, boards, sprints: [sprint], issues: { idSprint: [ticket] }, points: { idSprint: n }, epics: { clé: progression },
  //          done: [{ key, closedAt }] (boardDone), dueDates: { clé: date }, states: { clé: état }, project }
  constructor(data = {}) {
    this.data = { user: 'Sam Scrum', boards: [], sprints: [], issues: {}, points: {}, epics: {}, dueDates: {}, states: {}, project: 'PAY', ...data };
    this.calls = [];
    this.queries = [];   // { method, label } : l'étiquette passée à chaque lecture, pour vérifier qu'aucune n'est oubliée
    this.denyLabel = false;   // simule un champ Étiquettes restreint (Jira répond 400 à la recherche)
    this.created = [];
    this.denyCreate = false;
    this.factory = (url, email, token) => { this.credentials = { url, email, token }; return this; };
  }

  async myself() { this.calls.push('myself'); return this.data.user; }
  async boards() { this.calls.push('boards'); return this.data.boards; }
  async sprints() { this.calls.push('sprints'); return this.data.sprints; }
  async activeSprint() { this.calls.push('activeSprint'); return this.data.sprints.find(s => s.state === 'active') || null; }
  async sprint(id) {
    this.calls.push('sprint');
    const s = this.data.sprints.find(x => String(x.id) === String(id));
    if (!s) throw new JiraError('Ressource Jira introuvable (404).', 404);
    return s;
  }
  read(method, label) {
    this.calls.push(method);
    this.queries.push({ method, label: label || '' });
    if (label && this.denyLabel) throw new JiraError(`Jira refuse la recherche par étiquette « ${label} » : le champ Étiquettes est peut-être restreint pour ce compte.`, 400);
  }
  async sprintIssues(id, signal, label) { this.read('sprintIssues', label); return (this.data.issues[id] || []).filter(is => has(is, label)); }
  async boardIssues(board, from, to, signal, label) { this.read('boardIssues', label); return Object.values(this.data.issues).flat().filter(is => has(is, label)); }
  async boardDone(board, from, to, signal, label) { this.read('boardDone', label); return (this.data.done || []).filter(is => has(is, label)); }
  // Points terminés du sprint : avec une étiquette, calculés sur les tickets du sprint qui la portent (hors sous-tâches) ; sinon valeur donnée.
  async sprintDonePoints(id, signal, until, label) {
    this.read('sprintDonePoints', label);
    if (!label) return this.data.points[id] === undefined ? 0 : this.data.points[id];
    return (this.data.issues[id] || []).filter(is => is.done && has(is, label) && !/sous-t|sub-?task/i.test(is.type || '')).reduce((n, is) => n + (is.points || 0), 0);
  }
  // Avancement d'une epic : `epics[clé]` tel quel sans étiquette ; avec, calculé sur `epicIssues[clé]` ({ done, labels }).
  async epicProgress(board, key, signal, label) {
    this.read('epicProgress', label);
    if (label && this.data.epicIssues && this.data.epicIssues[key]) {
      const list = this.data.epicIssues[key].filter(is => has(is, label));
      return { done: list.filter(is => is.done).length, total: list.length, doneDates: [], pointsLeft: 0, pointsDone: 0, unestimated: 0 };
    }
    return this.data.epics[key] || { done: 0, total: 0, doneDates: [], pointsLeft: 0, pointsDone: 0, unestimated: 0 };
  }
  // Étiquettes seules des tickets du sprint (ou de tout le board en Kanban), hors sous-tâches ; `denySurvey` simule un échec de cette lecture.
  async labelSurvey(scope) {
    this.calls.push('labelSurvey');
    this.surveys = (this.surveys || 0) + 1;
    if (this.denySurvey) throw new JiraError('Jira indisponible (500).', 500);
    const list = scope.sprint ? this.data.issues[scope.sprint] || [] : Object.values(this.data.issues).flat();
    return list.filter(is => !/sous-t|sub-?task/i.test(is.type || '')).map(is => ({ key: is.key, labels: is.labels || [] }));
  }
  async numberFields() { this.calls.push('numberFields'); return this.data.numberFields || []; }
  async dueDate(key) { this.calls.push('dueDate'); return this.data.dueDates[key] || ''; }
  async issueInfo(key) { const s = this.data.states[key]; if (!s) throw new JiraError('Ressource Jira introuvable (404).', 404); return { summary: s.summary, type: s.type }; }
  async issueState(key) { const s = this.data.states[key]; if (!s) throw new JiraError('Ressource Jira introuvable (404).', 404); return s; }
  // Projets du board : `projects` (board multi-projets) ou le seul `project`.
  async boardProjects() { this.calls.push('boardProjects'); return this.data.projects || (this.data.project ? [this.data.project] : []); }
  async createIssue(fields) {
    if (this.denyCreate) throw new JiraError("Jira refuse la création du ticket (403).", 403);
    this.created.push(fields);
    const key = `${fields.project}-${100 + this.created.length}`;
    // `autoSprint` : le ticket créé entre dans ce sprint avec ses étiquettes, comme dans Jira quand le board l'y ajoute.
    if (this.data.autoSprint) (this.data.issues[this.data.autoSprint] ||= []).push({ key, type: fields.type, summary: fields.summary, status: 'À faire', statusCategory: 'new', parent: '', flagged: false, labels: fields.labels || [],
      epic: null, statusSince: '', startedAt: '', transitions: [], done: false, assignee: '', dueDate: '', closedAt: '', points: 0 });
    this.data.states[key] = { summary: fields.summary, type: fields.type, status: 'À faire', done: false };
    return key;
  }
}

module.exports = DoubleJira;
