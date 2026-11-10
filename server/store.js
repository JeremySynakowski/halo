'use strict';
// Persistance : un fichier JSON unique dans le dossier de données, écrit de façon atomique.

const fs = require('node:fs');
const { newID } = require('./logic');

class Store {
  constructor(path) {
    this.path = path;
    this.d = { passwordEnabled: false, passwordHash: '', passwordSalt: '', activeClient: '', syncMinutes: 15, stallDays: 3, todo: { items: [], auto: {} }, clients: [] };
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
    if (this.onBackup) this.onBackup();   // sauvegarde automatique datée (voir sauvegarde.js)
    if (this.onSave) this.onSave();   // synchronisation entre postes (voir synchro.js)
  }

  migrate() {
    const d = this.d;
    // Les installations antérieures, qui avaient toutes un mot de passe, le conservent.
    if (d.passwordEnabled === undefined) d.passwordEnabled = !!d.passwordHash;
    if (!d.syncMinutes && d.syncMinutes !== 0) d.syncMinutes = 15;
    if (d.stallDays === undefined) d.stallDays = 3;
    d.clients = d.clients || [];
    d.todo = cleanTodo(d.todo);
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

// Liste « À faire » : tâches saisies à la main et décisions sur les rappels automatiques.
// Les tâches faites depuis plus de 30 jours et les décisions de plus de 60 jours sont purgées.
const TODO_KEEP_DAYS = 30, AUTO_KEEP_DAYS = 60;
const dayStr = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function cleanTodo(todo, now = new Date()) {
  const ago = n => { const d = new Date(now); d.setDate(d.getDate() - n); return dayStr(d); };
  const keepItems = ago(TODO_KEEP_DAYS), keepAuto = ago(AUTO_KEEP_DAYS);
  const items = ((todo && todo.items) || []).filter(x => x && x.id && x.text && !(x.done && x.done < keepItems));
  const auto = {};
  for (const [k, v] of Object.entries((todo && todo.auto) || {})) {
    const when = v && (v.done || v.until);
    if (when && when >= keepAuto) auto[k] = v;
  }
  return { items, auto };
}

const team = (c, id) => (c && (c.teams || []).find(t => t.id === id)) || null;

module.exports = { Store, team, cleanTodo };
