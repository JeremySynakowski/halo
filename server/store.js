'use strict';
// Persistance : un fichier JSON unique dans le dossier de données, écrit de façon atomique.

const fs = require('node:fs');
const { newID } = require('./logic');

class Store {
  constructor(path) {
    this.path = path;
    this.d = { passwordHash: '', passwordSalt: '', activeClient: '', syncMinutes: 15, stallDays: 3, clients: [] };
  }

  static load(path) {
    const st = new Store(path);
    if (fs.existsSync(path)) {
      st.d = JSON.parse(fs.readFileSync(path, 'utf8'));
      st.migrate();
    }
    return st;
  }

  save() {
    const tmp = this.path + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.d, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, this.path);
  }

  migrate() {
    const d = this.d;
    if (!d.syncMinutes && d.syncMinutes !== 0) d.syncMinutes = 15;
    if (d.stallDays === undefined) d.stallDays = 3;
    d.clients = d.clients || [];
    for (const c of d.clients) {
      // Version 0.1 : un seul board par client, champs portés directement par le client.
      const hasLegacy = c.boardId || (c.subjects || []).length || (c.members || []).length;
      if ((!c.teams || c.teams.length === 0) && hasLegacy) {
        const t = { id: newID(), boardId: c.boardId || 0, boardName: c.boardName || '', selectedSprintId: 0, issueTypes: [],
          sprint: c.sprint || null, lastSync: null, lastSyncError: '', subjects: c.subjects || [], members: c.members || [],
          daily: c.daily || {}, photos: c.photos || [] };
        for (const s of t.subjects) {
          if (t.sprint && s.jiraKey && !(s.sprintIds || []).length) s.sprintIds = [t.sprint.id];
        }
        c.teams = [t];
        c.activeTeam = t.id;
      }
      for (const k of ['boardId', 'boardName', 'sprint', 'subjects', 'members', 'daily', 'photos', 'lastSync', 'lastSyncError']) delete c[k];
      c.teams = c.teams || [];
    }
  }

  client(id) { return this.d.clients.find(c => c.id === id) || null; }
}

const team = (c, id) => (c && (c.teams || []).find(t => t.id === id)) || null;

module.exports = { Store, team };
