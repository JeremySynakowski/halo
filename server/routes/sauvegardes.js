'use strict';
// Routeur « sauvegardes » : copies de `donnees.json`, manuelles ou automatiques, et leur restauration.
// Les gestionnaires sont appelés avec `this` = l'App (voir docs/structure-api.md).

// Remplace les données par une ancienne sauvegarde. La version actuelle est d'abord copiée (« avant-restauration »).
// Le mot de passe actuel est conservé : restaurer ne doit ni l'enlever ni enfermer dehors.
function restoreBackup({ body }) {
  const text = this.backups.read(body.name);
  const before = this.backups.snapshot('avant-restauration');
  const keep = ['passwordEnabled', 'passwordHash', 'passwordSalt'].map(k => [k, this.st.d[k]]);
  this.st.d = JSON.parse(text);
  for (const [k, v] of keep) this.st.d[k] = v;
  this.st.migrate();
  this.tokens.clear();
  this.needJiraRefresh = true;
  this.st.save();
  return { ok: true, before };
}

module.exports = { routes: [
  ['GET', '/api/sauvegardes', function () { return this.backups.list(); }],
  ['POST', '/api/sauvegardes', function () { return { name: this.backups.snapshot('manuelle') }; }],
  ['POST', '/api/sauvegardes/restore', restoreBackup],
] };
