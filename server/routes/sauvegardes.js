'use strict';
// Routeur « sauvegardes » : copies de `donnees.json`, manuelles ou automatiques, et leur restauration.
// Les gestionnaires sont appelés avec `this` = l'App (voir docs/structure-api.md).

const { Store } = require('../store');
const { bad } = require('../api-commun');

// Vérifie une sauvegarde avant de toucher à quoi que ce soit : forme valide, migrations réussies, format pas plus récent que Halo.
// (Les migrations nécessaires sont refaites en mémoire ; aucune copie « avant migration » : la sauvegarde est elle-même une copie.)
function checkedBackup(name) {
  const text = this.backups.read(name);
  const probe = Store.parse(text, this.st.path);
  if (probe.readOnly) throw bad(`Cette sauvegarde vient d'une version de Halo plus récente (format ${probe.readOnly.version}) : elle ne peut pas être restaurée ici.`);
  return { text, probe };
}

// Remplace les données par une ancienne sauvegarde. La version actuelle est d'abord copiée (« avant-restauration »).
// Le mot de passe actuel est conservé : restaurer ne doit ni l'enlever ni enfermer dehors.
function restoreBackup({ body }) {
  if (this.st.recovery) return recoverFromBackup.call(this, body.name);
  const { probe } = checkedBackup.call(this, body.name);
  const before = this.backups.snapshot('avant-restauration');
  const keep = ['passwordEnabled', 'passwordHash', 'passwordSalt'].map(k => [k, this.st.d[k]]);
  this.st.d = probe.d;
  for (const [k, v] of keep) this.st.d[k] = v;
  this.st.migrate();   // rejoue les migrations : la sauvegarde peut être d'un format plus ancien
  this.tokens.clear();
  this.needJiraRefresh = true;
  this.st.save();
  return { ok: true, before };
}

// Mode récupération : donnees.json est inutilisable. La sauvegarde choisie est vérifiée d'abord ; le fichier abîmé est
// ensuite renommé à côté (jamais écrasé), la sauvegarde prend sa place et Halo reprend son fonctionnement normal.
function recoverFromBackup(name) {
  const { probe } = checkedBackup.call(this, name);
  const kept = this.backups.restoreOver(name);
  Object.assign(this.st, { d: probe.d, readOnly: null, warnings: probe.warnings, recovery: null, loaded: true });
  if (probe.migrated) this.st.save();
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
