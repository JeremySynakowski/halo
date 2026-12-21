'use strict';
// Schéma de donnees.json : numéro de version, migrations numérotées et validation structurelle (sans bibliothèque, ADR 0001).
//  - `schemaVersion` absent = version 0 (installations d'avant le numéro) ;
//  - chaque migration fait passer de la version N-1 à la version N, dans l'ordre, et doit pouvoir être rejouée sans effet ;
//  - pour faire évoluer le format : ajouter une migration à la fin de MIGRATIONS (le numéro SCHEMA_VERSION suit seul).

const { newID } = require('./logic');

// Version 1 : un client portait directement son board, ses sujets, ses membres… ; tout est désormais dans ses équipes.
function versionUn(d) {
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
  // Les installations antérieures, qui avaient toutes un mot de passe, le conservent.
  if (d.passwordEnabled === undefined) d.passwordEnabled = !!d.passwordHash;
  if (!d.syncMinutes && d.syncMinutes !== 0) d.syncMinutes = 15;
  if (d.stallDays === undefined) d.stallDays = 3;
}

// Version 2 : l'équipe peut porter une étiquette Jira (`label`) et un nom d'affichage (`name`). Aucune donnée n'est réécrite :
// une équipe sans étiquette garde son comportement (pas de filtre), sans nom elle s'appelle comme son board.
// La version sert de garde-fou : un Halo plus ancien passe en lecture seule au lieu de mélanger les équipes d'un même sprint.
function versionDeux(d) {
  for (const c of d.clients || []) for (const t of (c && c.teams) || []) if (t && typeof t === 'object' && typeof t.label !== 'string' && t.label !== undefined) delete t.label;
}

const MIGRATIONS = [{ version: 1, up: versionUn }, { version: 2, up: versionDeux }];
const SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1].version;

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);

// Numéro de schéma lu dans des données brutes (0 si absent ou invalide).
const versionOf = d => (isObj(d) && Number.isInteger(d.schemaVersion) && d.schemaVersion > 0 ? d.schemaVersion : 0);

// Applique les migrations qui manquent. Les données d'une version plus récente ne sont jamais touchées.
// Renvoie true si quelque chose a changé de version.
// `replay` : rejoue toutes les migrations (données qui viennent d'ailleurs : autre poste, sauvegarde), possible car elles sont idempotentes.
function migrate(d, migrations = MIGRATIONS, { replay = false } = {}) {
  const was = versionOf(d);
  const latest = migrations.length ? migrations[migrations.length - 1].version : 0;
  if (was > latest) return false;
  const start = replay ? 0 : was;
  for (const m of migrations) {
    if (m.version <= start) continue;
    m.up(d);
    d.schemaVersion = m.version;
  }
  return was !== d.schemaVersion;
}

// Vérifie la forme des collections principales. `errors` empêche de charger ; `warnings` signale sans bloquer.
function validate(d) {
  const errors = [], warnings = [];
  if (!isObj(d)) return { errors: ['le fichier ne contient pas un objet JSON'], warnings };
  if (!Array.isArray(d.clients)) return { errors: ['la liste des clients est absente ou invalide'], warnings };
  if (d.todo !== undefined && !isObj(d.todo)) errors.push('la liste « À faire » est invalide');
  else if (d.todo && d.todo.items !== undefined && !Array.isArray(d.todo.items)) errors.push('la liste « À faire » est invalide');
  if (d.schemaVersion !== undefined && versionOf(d) === 0) warnings.push('numéro de version du fichier invalide : traité comme une ancienne version');
  const arrays = (o, keys, where) => { for (const k of keys) if (o[k] !== undefined && !Array.isArray(o[k])) errors.push(`${where} : « ${k} » devrait être une liste`); };
  d.clients.forEach((c, i) => {
    const where = `client n°${i + 1}`;
    if (!isObj(c)) { errors.push(`${where} invalide`); return; }
    if (!c.id) warnings.push(`${where} sans identifiant`);
    arrays(c, ['teams', 'subjects', 'members', 'photos'], where);
    if (!Array.isArray(c.teams)) return;
    c.teams.forEach((t, j) => {
      const w = `${where}, équipe n°${j + 1}`;
      if (!isObj(t)) { errors.push(`${w} invalide`); return; }
      if (!t.id) warnings.push(`${w} sans identifiant`);
      arrays(t, ['subjects', 'members', 'photos', 'retroSessions', 'retroTemplates'], w);
    });
  });
  return { errors, warnings };
}

module.exports = { SCHEMA_VERSION, MIGRATIONS, migrate, validate, versionOf };
