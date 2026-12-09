'use strict';
// Double en mémoire de l'accès Jira (server/jira/client.js) : mêmes méthodes, mêmes formes de retour, aucun réseau.
// Se branche dans l'App par l'option `jira` : new App(store, 0, () => {}, synchro, backups, { jira: double.factory }).
// Les sprints et tickets sont donnés dans la forme que Halo manipule (déjà transformée), pas dans celle de l'API REST.

const { JiraError } = require('../../jira');

class DoubleJira {
  // data : { user, boards, sprints: [sprint], issues: { idSprint: [ticket] }, points: { idSprint: n }, epics: { clé: progression },
  //          done: [{ key, closedAt }] (boardDone), dueDates: { clé: date }, states: { clé: état }, project }
  constructor(data = {}) {
    this.data = { user: 'Sam Scrum', boards: [], sprints: [], issues: {}, points: {}, epics: {}, dueDates: {}, states: {}, project: 'PAY', ...data };
    this.calls = [];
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
  async sprintIssues(id) { this.calls.push('sprintIssues'); return this.data.issues[id] || []; }
  async boardIssues() { this.calls.push('boardIssues'); return Object.values(this.data.issues).flat(); }
  async boardDone() { this.calls.push('boardDone'); return this.data.done || []; }
  async sprintDonePoints(id) { this.calls.push('sprintDonePoints'); return this.data.points[id] || 0; }
  async epicProgress(board, key) {
    this.calls.push('epicProgress');
    return this.data.epics[key] || { done: 0, total: 0, doneDates: [], pointsLeft: 0, pointsDone: 0, unestimated: 0 };
  }
  async dueDate(key) { this.calls.push('dueDate'); return this.data.dueDates[key] || ''; }
  async issueInfo(key) { const s = this.data.states[key]; if (!s) throw new JiraError('Ressource Jira introuvable (404).', 404); return { summary: s.summary, type: s.type }; }
  async issueState(key) { const s = this.data.states[key]; if (!s) throw new JiraError('Ressource Jira introuvable (404).', 404); return s; }
  async boardProject() { this.calls.push('boardProject'); return this.data.project; }
  async createIssue(fields) {
    if (this.denyCreate) throw new JiraError("Jira refuse la création du ticket (403).", 403);
    this.created.push(fields);
    const key = `${fields.project}-${100 + this.created.length}`;
    this.data.states[key] = { summary: fields.summary, type: fields.type, status: 'À faire', done: false };
    return key;
  }
}

module.exports = DoubleJira;
