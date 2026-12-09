'use strict';
// Sauvegardes automatiques de donnees.json : copies datées dans le dossier « sauvegardes » du dossier de données.
//  - une copie à chaque lancement (si les données ont changé depuis la dernière) ;
//  - une copie après une modification, au plus toutes les 30 minutes ;
//  - une copie « avant restauration » juste avant de remplacer les données par une ancienne version ;
//  - rotation : les 10 plus récentes, plus la dernière de chacun des 14 derniers jours.
//  - une copie « avant import » juste avant l'import d'un export complet (server/echange.js) ;
//  - une copie « avant migration » juste avant que les données soient converties au nouveau format ;
// Si donnees.json est inutilisable au lancement, Halo démarre en mode récupération : l'utilisateur choisit la copie à restaurer (voir restoreOver).

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { validate } = require('./schema');

const DIR_NAME = 'sauvegardes';
const MIN_GAP_MS = 30 * 60 * 1000;
const KEEP_RECENT = 10;
const KEEP_DAYS = 14;
const NAME_RE = /^donnees-(\d{8})-(\d{6})(?:-([a-z-]+))?\.json$/;

class BackupError extends Error {}

const pad = n => String(n).padStart(2, '0');
const stamp = d => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
const sha = text => crypto.createHash('sha256').update(text).digest('hex');

// Date (ms) lue dans le nom d'un fichier de sauvegarde, ou NaN.
function nameTime(name) {
  const m = NAME_RE.exec(name);
  if (!m) return NaN;
  const [d, t] = [m[1], m[2]];
  return new Date(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8), +t.slice(0, 2), +t.slice(2, 4), +t.slice(4, 6)).getTime();
}
const dayKey = ms => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

// Résumé lisible d'un contenu de donnees.json : null si illisible.
function summarize(text) {
  let d;
  try { d = JSON.parse(text); } catch (e) { return null; }
  if (validate(d).errors.length) return null;
  let teams = 0, photos = 0;
  for (const c of d.clients) for (const t of c.teams || []) { teams++; photos += (t.photos || []).filter(p => !p.replaced).length; }
  return { clients: d.clients.length, teams, photos };
}

class Backups {
  constructor(dataDir, dataFile, { now = () => Date.now(), log = () => {} } = {}) {
    this.dir = path.join(dataDir, DIR_NAME);
    this.file = dataFile;
    this.now = now;
    this.log = log;
    this.lastAt = 0;
  }

  names() {
    try { return fs.readdirSync(this.dir).filter(n => NAME_RE.test(n)).sort().reverse(); } catch (e) { return []; }
  }

  // Écrit une copie du texte donné. label : '' (automatique), 'manuelle', 'avant-restauration'.
  write(text, label = '') {
    fs.mkdirSync(this.dir, { recursive: true });
    // Deux copies dans la même seconde : la seconde est décalée jusqu'à trouver un nom libre.
    let at = this.now(), name;
    do { name = `donnees-${stamp(new Date(at))}${label ? '-' + label : ''}.json`; at += 1000; } while (fs.existsSync(path.join(this.dir, name)));
    const target = path.join(this.dir, name);
    const tmp = target + '.tmp';
    fs.writeFileSync(tmp, text, { mode: 0o600 });
    fs.renameSync(tmp, target);
    this.lastAt = this.now();
    this.prune();
    return name;
  }

  // Copie le fichier de données actuel (tel qu'il est sur le disque).
  snapshot(label = '') {
    let text;
    try { text = fs.readFileSync(this.file, 'utf8'); } catch (e) { return null; }
    if (!summarize(text)) return null;      // ne jamais sauvegarder un fichier illisible
    return this.write(text, label);
  }

  // Au lancement : une copie si les données ont changé depuis la dernière sauvegarde.
  atStart() {
    try {
      const text = fs.readFileSync(this.file, 'utf8');
      if (!summarize(text)) return null;
      const last = this.names()[0];
      if (last && sha(fs.readFileSync(path.join(this.dir, last), 'utf8')) === sha(text)) { this.lastAt = this.now(); return null; }
      return this.write(text);
    } catch (e) { return null; }
  }

  // Après chaque enregistrement des données : une copie si la dernière date de plus de 30 minutes.
  afterSave() {
    if (this.now() - this.lastAt < MIN_GAP_MS) return null;
    try { return this.snapshot(); } catch (e) { this.log('sauvegarde automatique impossible :', e.message); return null; }
  }

  prune() {
    const names = this.names();               // du plus récent au plus ancien
    const keep = new Set(names.slice(0, KEEP_RECENT));
    const limit = this.now() - KEEP_DAYS * 86400000;
    const days = new Set();
    for (const n of names) {
      const t = nameTime(n), k = dayKey(t);
      if (t >= limit && !days.has(k)) { days.add(k); keep.add(n); }
    }
    for (const n of names) if (!keep.has(n)) { try { fs.unlinkSync(path.join(this.dir, n)); } catch (e) { /* déjà supprimée */ } }
  }

  list() {
    return this.names().map(name => {
      const full = path.join(this.dir, name);
      let size = 0, sum = null;
      try { size = fs.statSync(full).size; sum = summarize(fs.readFileSync(full, 'utf8')); } catch (e) { /* illisible */ }
      const kind = (NAME_RE.exec(name) || [])[3] || '';
      return { name, at: new Date(nameTime(name)).toISOString(), size, kind: kind === 'manuelle' ? 'manual' : kind === 'avant-restauration' ? 'before' : kind === 'avant-migration' ? 'migration' : kind === 'avant-import' ? 'import' : 'auto', ...(sum || { clients: 0, teams: 0, photos: 0 }), valid: !!sum };
    });
  }

  read(name) {
    if (!NAME_RE.test(String(name))) throw new BackupError('Nom de sauvegarde invalide.');
    let text;
    try { text = fs.readFileSync(path.join(this.dir, name), 'utf8'); } catch (e) { throw new BackupError('Sauvegarde introuvable.'); }
    if (!summarize(text)) throw new BackupError('Cette sauvegarde est illisible.');
    return text;
  }

  // Remplace donnees.json par une sauvegarde valide. Un fichier existant n'est jamais écrasé : il est renommé
  // donnees.corrompu-…json à côté. Renvoie le nom du fichier gardé, ou null s'il n'y en avait pas.
  restoreOver(name) {
    const text = this.read(name);
    let kept = null;
    if (fs.existsSync(this.file)) {
      kept = `donnees.corrompu-${stamp(new Date(this.now()))}.json`;
      let n = 1;
      while (fs.existsSync(path.join(path.dirname(this.file), kept))) kept = `donnees.corrompu-${stamp(new Date(this.now()))}-${++n}.json`;
      fs.renameSync(this.file, path.join(path.dirname(this.file), kept));
    }
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, text, { mode: 0o600 });
    fs.renameSync(tmp, this.file);
    return kept;
  }
}

module.exports = { Backups, BackupError, DIR_NAME, MIN_GAP_MS, KEEP_RECENT, KEEP_DAYS, summarize, nameTime };
