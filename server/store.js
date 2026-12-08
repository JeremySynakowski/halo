'use strict';
// Persistance : un fichier JSON unique dans le dossier de données, écrit de façon atomique.

const fs = require('node:fs');
const { SCHEMA_VERSION, MIGRATIONS, migrate: migrateData, validate, versionOf } = require('./schema');

const emptyData = () => ({ schemaVersion: SCHEMA_VERSION, passwordEnabled: false, passwordHash: '', passwordSalt: '', activeClient: '', syncMinutes: 15, stallDays: 3, todo: { items: [], auto: {} }, clients: [] });

class DataError extends Error {
  // code : 'unreadable' (JSON illisible), 'invalid' (schéma faux), 'migration' (une migration a échoué).
  constructor(code, message, cause) { super(message, cause ? { cause } : undefined); this.code = code; }
}

class Store {
  constructor(path) {
    this.path = path;
    this.d = emptyData();
    this.readOnly = null;      // { version, supported } : données d'une version de Halo plus récente, jamais réécrites
    this.recovery = null;      // { code, message } : fichier inutilisable, en attente d'une restauration choisie par l'utilisateur
    this.warnings = [];        // champs invalides non bloquants repérés au chargement
  }

  // Lit, valide puis migre le fichier. Ne l'écrit jamais : l'appelant décide (voir main.js).
  //  - beforeMigrate(texte) : appelée avec le contenu d'origine avant toute migration qui change la version ;
  //  - migrations : liste de remplacement, pour les tests.
  static load(path, opts) {
    if (!fs.existsSync(path)) return new Store(path);
    return Store.parse(fs.readFileSync(path, 'utf8'), path, opts);
  }

  // Valide puis migre un contenu de fichier, sans rien écrire (sert aussi à vérifier une sauvegarde avant de la restaurer).
  static parse(text, path, { beforeMigrate, migrations } = {}) {
    const st = new Store(path);
    let d;
    try { d = JSON.parse(text); } catch (e) { throw new DataError('unreadable', `Le fichier de données est illisible (${e.message}).`, e); }
    const { errors, warnings } = validate(d);
    if (errors.length) throw new DataError('invalid', `Le fichier de données est abîmé : ${errors.slice(0, 3).join(' ; ')}.`);
    st.warnings = warnings;
    st.d = d;
    const latest = (migrations || MIGRATIONS).slice(-1)[0];
    const was = versionOf(d);
    if (latest && was < latest.version && beforeMigrate) beforeMigrate(text);
    try { st.migrate(migrations); } catch (e) { throw new DataError('migration', `La mise à jour du format des données a échoué (${e.message}). Le fichier d'origine n'a pas été modifié.`, e); }
    st.migrated = versionOf(st.d) > was;   // le format a changé : l'appelant écrit le fichier converti
    return st;
  }

  // Verrouillé : aucune écriture (données d'une version plus récente, ou en attente de restauration).
  get locked() { return !!(this.readOnly || this.recovery); }

  save() {
    if (this.locked) return;
    const tmp = this.path + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.d, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, this.path);
    if (this.onBackup) this.onBackup();   // sauvegarde automatique datée (voir sauvegarde.js)
    if (this.onSave) this.onSave();   // synchronisation entre postes (voir synchro.js)
  }

  // Au chargement : seules les migrations manquantes. Appelée sans argument sur des données qui viennent d'ailleurs
  // (autre poste, sauvegarde restaurée) : toutes les migrations sont rejouées, elles sont idempotentes.
  migrate(migrations) {
    const d = this.d;
    d.clients = d.clients || [];
    migrateData(d, migrations, { replay: !migrations && this.loaded });
    const v = versionOf(d);
    this.readOnly = v > SCHEMA_VERSION ? { version: v, supported: SCHEMA_VERSION } : null;
    if (!this.readOnly) d.todo = cleanTodo(d.todo);
    this.loaded = true;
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

module.exports = { Store, DataError, team, cleanTodo };
