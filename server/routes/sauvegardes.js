'use strict';
// Routeur « sauvegardes » : copies de `donnees.json`, manuelles ou automatiques, et leur restauration.
// Les gestionnaires sont appelés avec `this` = l'App (voir docs/structure-api.md).

const { Store } = require('../store');

// Remplace les données par une ancienne sauvegarde. La version actuelle est d'abord copiée (« avant-restauration »).
// Le mot de passe actuel est conservé : restaurer ne doit ni l'enlever ni enfermer dehors.
function restoreBackup({ body }) {
  if (this.st.recovery) return recoverFromBackup.call(this, body.name);
  const text = this.backups.read(body.name);
  const before = this.backups.snapshot('avant-restauration');
  const keep = ['passwordEnabled', 'passwordHash', 'passwordSalt'].map(k => [k, this.st.d[k]]);
  this.st.d = JSON.parse(text);
  for (const [k, v] of keep) this.st.d[k] = v;
  this.st.migrate();   // rejoue les migrations : la sauvegarde peut être d'un format plus ancien
  this.tokens.clear();
  this.needJiraRefresh = true;
  this.st.save();
  return { ok: true, before };
}

// Mode récupération : donnees.json est inutilisable. Le fichier abîmé est renommé à côté (jamais écrasé),
// la sauvegarde choisie prend sa place, puis Halo reprend son fonctionnement normal sans redémarrer.
function recoverFromBackup(name) {
  const kept = this.backups.restoreOver(name);
  const fresh = Store.load(this.st.path, { beforeMigrate: text => this.backups.write(text, 'avant-migration') });
  Object.assign(this.st, { d: fresh.d, readOnly: fresh.readOnly, warnings: fresh.warnings, recovery: null, loaded: true });
  if (fresh.migrated) this.st.save();
  this.tokens.clear();
  this.needJiraRefresh = true;
  if (this.afterRecovery) this.afterRecovery();
  return { ok: true, kept };
}

module.exports = { routes: [
  ['GET', '/api/sauvegardes', function () { return this.backups.list(); }],
  ['POST', '/api/sauvegardes', function () { return { name: this.backups.snapshot('manuelle') }; }],
  ['POST', '/api/sauvegardes/restore', restoreBackup],
] };
