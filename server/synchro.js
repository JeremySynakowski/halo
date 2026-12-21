'use strict';
// Synchronisation entre postes : les données de Halo sont recopiées dans un fichier d'un dossier choisi par le Scrum Master
// (typiquement un dossier OneDrive que Windows synchronise entre ses postes), et reprises sur ses autres postes.
// Aucun appel réseau : on ne fait que lire et écrire un fichier. Même principe que Prism.
//
// Versions : chaque écriture porte un numéro (rev) et celui de la version qu'elle remplace (parentRev). Ce poste retient la
// dernière version écrite ou reprise (base) et l'empreinte de ses données à ce moment-là :
//  - rien de plus récent ailleurs : on écrit si les données ont changé ici ;
//  - version plus récente ailleurs et rien modifié ici : reprise automatique ;
//  - modifications des deux côtés : fusion automatique si elles touchent des éléments différents (un membre ajouté ici, une météo
//    changée là) grâce à la dernière version commune, conservée dans synchro-base.json ; sinon (le même champ modifié des deux côtés)
//    le Scrum Master choisit, et l'autre version est copiée dans le dossier « conflits ».
//
// Ce qui reste propre à chaque poste (jamais écrit dans le fichier, jamais écrasé par une reprise) :
//  - le jeton Jira (chiffré pour le compte Windows), le mot de passe, le profil et l'équipe actifs ;
//  - ce qui vient de Jira et se relit à chaque synchronisation : sprint affiché, vélocités, avancement des epics,
//    et pour chaque ticket son statut, ses points, son epic… (les saisies du Scrum Master, elles, sont partagées).

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');

const FILE_NAME = 'halo-synchro.json';
const FILE_VERSION = 2;   // format du fichier ; un fichier plus récent n'est ni lu ni écrasé par un Halo plus ancien
const CONFLICT_DIR = 'conflits';
// Journal : un fichier par poste dans ce sous-dossier (chaque poste n'écrit que le sien, tous les lisent : pas de conflit OneDrive).
const JOURNAL_DIR = 'journal';
const JOURNAL_DAYS = 30, JOURNAL_MAX = 500, JOURNAL_GROUP_MS = 15 * 60000;
const JOURNAL_KINDS = ['envoi', 'reprise', 'fusion', 'conflit', 'resolution', 'restauration'];
const CONFIG_NAME = 'synchro.json';   // dans le dossier de données : propre à ce poste, jamais synchronisé
const BASE_NAME = 'synchro-base.json';   // dernière version commune (données partagées), pour fusionner
const MAX_BYTES = 64 << 20;
const SOON_MS = 3000, TICK_MS = 30000;

const LOCAL = {
  top: ['passwordEnabled', 'passwordHash', 'passwordSalt', 'activeClient', 'schemaVersion'],   // schemaVersion : propre à ce poste (voir docs/format-donnees.md)
  client: ['tokenEnc', 'tokenHint', 'tokenExpiry', 'activeTeam'],
  team: ['selectedSprintId', 'sprint', 'lastSync', 'lastSyncError', 'velocity', 'sprintVelocities', 'velocityFinal', 'epicProgress', 'throughputDone', 'anomalies', 'cacheLabel'],
};
// Champ d'un sujet propre au poste : son rang et tout ce qui est lu dans Jira (jiraUrl, jiraStatus, jiraPoints…), sauf la clé.
const localSubjectKey = k => k === 'rank' || (k.startsWith('jira') && k !== 'jiraKey');

class SyncError extends Error {}
const fail = msg => new SyncError(msg);
const clone = v => JSON.parse(JSON.stringify(v));

/* ----------------------------- Données partagées ----------------------------- */

// Copie des données sans ce qui est propre au poste.
function sharedPart(d) {
  const o = clone(d);
  for (const k of LOCAL.top) delete o[k];
  for (const c of o.clients || []) {
    for (const k of LOCAL.client) delete c[k];
    for (const t of c.teams || []) {
      for (const k of LOCAL.team) delete t[k];
      for (const s of t.subjects || []) for (const k of Object.keys(s)) if (localSubjectKey(k)) delete s[k];
    }
  }
  return o;
}

// JSON aux clés triées : même contenu, même texte, quel que soit l'ordre des propriétés.
function canon(v) {
  if (Array.isArray(v)) return '[' + v.map(x => (x === undefined ? 'null' : canon(x))).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
  return JSON.stringify(v === undefined ? null : v);
}
// Vue des données utilisée pour COMPARER (empreinte, égalité, différences) : sans l'horodatage de ce que chaque poste crée de son côté
// quand il importe la même chose de Jira (date de création d'un ticket ou d'un objectif de sprint, heure d'une ligne d'historique).
// Sans cela, deux postes qui synchronisent Jira à quelques secondes d'écart verraient des « modifications » qui n'en sont pas.
function comparable(part) {
  const o = clone(part);
  for (const c of o.clients || []) for (const t of c.teams || []) {
    for (const s of t.subjects || []) {
      if (s.jiraKey) delete s.createdAt;
      if (Array.isArray(s.history)) s.history = s.history.map(h => ({ field: h.field, from: h.from, to: h.to }));
    }
    for (const ob of t.objectives || []) if (ob.jiraSprintId) delete ob.createdAt;
  }
  return o;
}
const hashOf = part => crypto.createHash('sha256').update(canon(comparable(part))).digest('hex');

// Aucune donnée saisie sur ce poste : une reprise ne peut rien écraser.
const isEmptyData = d => !(d.clients || []).length && !((d.todo || {}).items || []).length;

// Données reprises d'un autre poste (`remote`, sans ce qui est propre au poste), complétées de ce qui est propre à ce poste (`local`).
function mergeRemote(local, remote) {
  const d = clone(remote);
  for (const k of LOCAL.top) if (k in local) d[k] = local[k];
  d.clients = d.clients || [];
  for (const c of d.clients) {
    const lc = (local.clients || []).find(x => x.id === c.id);
    for (const k of LOCAL.client) if (lc && k in lc) c[k] = lc[k];
    if (c.tokenEnc === undefined) c.tokenEnc = '';   // profil venu d'un autre poste : le jeton est à ressaisir ici
    c.teams = c.teams || [];
    if (!c.teams.some(t => t.id === c.activeTeam)) c.activeTeam = c.teams.length ? c.teams[0].id : '';
    for (const t of c.teams) {
      const lt = lc && (lc.teams || []).find(x => x.id === t.id);
      for (const k of LOCAL.team) if (lt && k in lt) t[k] = lt[k];
      if (t.selectedSprintId === undefined) t.selectedSprintId = 0;
      if (t.sprint === undefined) t.sprint = null;
      for (const s of t.subjects || []) {
        // Sujet déjà connu ici (même identifiant, sinon même ticket Jira) : ses champs lus dans Jira sont conservés.
        const ls = lt && (lt.subjects || []).find(x => x.id === s.id || (s.jiraKey && x.jiraKey === s.jiraKey));
        if (ls) for (const k of Object.keys(ls)) if (localSubjectKey(k)) s[k] = ls[k];
      }
    }
  }
  if (!d.clients.some(c => c.id === d.activeClient)) d.activeClient = (d.clients.find(c => !c.archived) || d.clients[0] || {}).id || '';
  return d;
}

/* ----------------------------- Fusion à trois voies ----------------------------- */

const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const isIdList = v => Array.isArray(v) && v.every(x => isObj(x) && typeof x.id === 'string');
const same = (x, y) => canon(x) === canon(y);

// Fusion de `local` et `remote`, deux évolutions d'une même version commune `base`. Ce qui n'a changé que d'un côté est repris ;
// les listes d'éléments à identifiant (sujets, membres, photos, actions…) sont fusionnées élément par élément ; les listes sans
// identifiant qui ne font que s'allonger (historique, commentaires) sont réunies. Ce que les deux côtés ont modifié
// différemment est signalé dans `conflicts` (chemin du champ) : la fusion automatique n'est alors pas possible.
function merge3(base, local, remote, where = '', conflicts = []) {
  if (same(local, remote)) return local;
  if (same(base, local)) return remote;
  if (same(base, remote)) return local;
  if (isObj(local) && isObj(remote)) {
    const b = isObj(base) ? base : {}, out = {};
    for (const k of new Set([...Object.keys(local), ...Object.keys(remote)])) {
      const v = merge3(b[k], local[k], remote[k], where + '/' + k, conflicts);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  if (isIdList(local) && isIdList(remote) && (base === undefined || isIdList(base))) {
    const idx = list => new Map((list || []).map(x => [x.id, x]));
    const b = idx(base), l = idx(local), r = idx(remote);
    // Ordre de l'autre poste, puis les ajouts de ce poste
    const ids = [...r.keys(), ...[...l.keys()].filter(id => !r.has(id))];
    // (un élément supprimé d'un côté et modifié de l'autre est signalé par la fusion de l'élément lui-même)
    const out = [];
    for (const id of ids) {
      const v = merge3(b.get(id), l.get(id), r.get(id), `${where}/${id}`, conflicts);
      if (v !== undefined) out.push(v);
    }
    return out;
  }
  if (Array.isArray(local) && Array.isArray(remote) && Array.isArray(base)) {
    // Listes sans identifiant qui ne font que s'allonger des deux côtés : réunies
    const grows = x => x.length >= base.length && base.every((v, i) => same(v, x[i]));
    if (grows(local) && grows(remote)) {
      const mine = local.slice(base.length), theirs = remote.slice(base.length);
      return [...base, ...theirs, ...mine.filter(v => !theirs.some(w => same(v, w)))];
    }
  }
  conflicts.push(where || '/');
  return local;
}

/* ----------------------------- Différences (aide au choix) ----------------------------- */

const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;
// Résumé des différences entre deux jeux de données partagées, pour aider à choisir la version à garder.
function diffSummary(rawA, rawB) {
  const a = comparable(rawA), b = comparable(rawB);
  const byId = (list, f = x => x) => new Map((list || []).map(x => [x && x.id, f(x)]));
  const differing = (x, y) => { let n = 0; for (const k of new Set([...x.keys(), ...y.keys()])) if (!x.has(k) || !y.has(k) || canon(x.get(k)) !== canon(y.get(k))) n++; return n; };
  const teams = d => new Map((d.clients || []).flatMap(c => (c.teams || []).map(t => [t.id, t])));
  const ta = teams(a), tb = teams(b), tot = {};
  const add = (k, n) => { if (n) tot[k] = (tot[k] || 0) + n; };
  for (const id of new Set([...ta.keys(), ...tb.keys()])) {
    const x = ta.get(id) || {}, y = tb.get(id) || {};
    add('sujets', differing(byId(x.subjects), byId(y.subjects)));
    add('membres', differing(byId(x.members), byId(y.members)));
    add('objectifs', differing(byId(x.objectives), byId(y.objectives)));
    add('photos', differing(byId(x.photos), byId(y.photos)));
    add('actions', differing(byId(x.actions), byId(y.actions)));
    add('impediments', differing(byId(x.impediments), byId(y.impediments)));
    add('rétros', differing(byId(x.retroSessions), byId(y.retroSessions)) + differing(byId(x.retroTemplates), byId(y.retroTemplates)) + differing(byId(x.retroDecks), byId(y.retroDecks)));
    if (canon(x.daily || {}) !== canon(y.daily || {})) add('daily', 1);
  }
  add('tâches', differing(byId((a.todo || {}).items), byId((b.todo || {}).items)));
  const prof = d => byId(d.clients, c => ({ n: c.name, u: c.jiraUrl, e: c.email, a: !!c.archived, t: (c.teams || []).map(t => [t.id, t.boardId, t.boardName, t.name || '', t.label || '']) }));
  add('profils', differing(prof(a), prof(b)));
  const reg = d => canon({ s: d.syncMinutes, d: d.stallDays });
  const labels = {
    sujets: ['sujet annoté différemment', 'sujets annotés différemment'], membres: ['membre', 'membres'], objectifs: ['objectif', 'objectifs'],
    photos: ['photo du jour', 'photos du jour'], actions: ['action de rétrospective', 'actions de rétrospective'], impediments: ['impediment', 'impediments'], rétros: ['séance, déroulé ou support de rétrospective', 'séances, déroulés ou supports de rétrospective'],
    tâches: ['tâche « À faire »', 'tâches « À faire »'], profils: ['profil client', 'profils client'],
  };
  const out = Object.keys(labels).filter(k => tot[k]).map(k => plural(tot[k], ...labels[k]));
  if (tot.daily) out.push('Saisies du jour différentes (météos, points clés)');
  if (reg(a) !== reg(b)) out.push('Réglages différents');
  return out;
}

/* ----------------------------- Fichiers ----------------------------- */

// En-tête d'abord, « state » en dernier. `device` : { id, name }.
function buildFile(part, parentRev, device) {
  const now = new Date().toISOString();
  return { app: 'halo', kind: 'synchro', version: FILE_VERSION, rev: crypto.randomBytes(8).toString('hex'), parentRev: parentRev || null, device, savedAt: now, state: part };
}
// Fichier de synchronisation valide, ou null.
function parseFile(text) {
  let f;
  try { f = JSON.parse(String(text).replace(/^\uFEFF/, '')); } catch (e) { return null; }
  if (!f || f.app !== 'halo' || f.kind !== 'synchro' || !/^[A-Za-z0-9-]{1,64}$/.test(String(f.rev)) || !f.state || typeof f.state !== 'object' || Array.isArray(f.state)) return null;
  return f;
}
// Fichier de journal valide (événements de types connus seulement), ou null.
function parseJournal(text) {
  let f;
  try { f = JSON.parse(String(text).replace(/^\uFEFF/, '')); } catch (e) { return null; }
  if (!f || f.app !== 'halo' || f.kind !== 'journal' || !f.device || typeof f.device !== 'object' || !Array.isArray(f.events)) return null;
  const events = f.events.filter(e => e && typeof e.at === 'string' && JOURNAL_KINDS.includes(e.kind))
    .map(e => ({ at: e.at, kind: e.kind, ...(e.peer ? { peer: String(e.peer) } : {}), detail: Array.isArray(e.detail) ? e.detail.map(String) : [] }));
  return { device: { id: String(f.device.id || ''), name: String(f.device.name || '') }, events };
}
// Résumé des différences, sans jamais faire échouer l'opération qui le demande.
function safeDiff(a, b) { try { return diffSummary(a, b); } catch (e) { return []; } }

const sleepSync = ms => { try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); } catch (e) { /* tant pis */ } };
// Écriture atomique : fichier temporaire dans le même dossier puis remplacement, pour que OneDrive n'envoie jamais un fichier
// à moitié écrit. Quelques essais si OneDrive tient le fichier.
function writeAtomic(file, text) {
  const tmp = path.join(path.dirname(file), `.${path.basename(file)}.${crypto.randomBytes(4).toString('hex')}.tmp`);
  fs.writeFileSync(tmp, text, 'utf8');
  try {
    for (let n = 1; ; n++) {
      try { fs.renameSync(tmp, file); return; } catch (e) {
        if (n >= 5) { fs.copyFileSync(tmp, file); return; }   // dernier recours : copie par-dessus
        sleepSync(150 * n);
      }
    }
  } finally { try { fs.unlinkSync(tmp); } catch (e) { /* déjà déplacé */ } }
}
const safeName = s => String(s || '').replace(/[^A-Za-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'poste';
const stamp = () => new Date().toISOString().replace(/[-:]/g, '').replace(/\..*$/, '').replace('T', '-');

const underPath = (p, parent) => {
  if (!parent) return false;
  const norm = x => path.resolve(x).replace(/[\\/]+$/, '').toLowerCase() + path.sep;
  return norm(p).startsWith(norm(parent));
};

/* ----------------------------- Le service ----------------------------- */

class Synchro {
  // store : Store de l'application ; dataDir : dossier de données de ce poste ; appRoot : dossier de l'application.
  // opts.oneDriveRoots : dossiers OneDrive de ce poste (par défaut, lus dans l'environnement Windows).
  constructor(store, dataDir, appRoot, opts = {}) {
    this.st = store;
    this.dir = dataDir;
    this.appRoot = appRoot;
    this.cfgPath = path.join(dataDir, CONFIG_NAME);
    this.basePath = path.join(dataDir, BASE_NAME);
    this.oneDriveRoots = opts.oneDriveRoots || ['OneDriveCommercial', 'OneDrive', 'OneDriveConsumer'].map(k => process.env[k]).filter(Boolean);
    this.log = opts.log || (() => {});
    this.onApplied = opts.onApplied || (() => {});
    this.computer = opts.computer || os.hostname();
    this.cfg = this.readConfig();
    this.state = this.on ? 'ok' : 'off';
    this.msg = '';
    this.at = null;
    this.conflict = null;
    this.timer = null;
    this.tick = null;
    this.jEvents = null;   // événements de ce poste (lus au premier besoin)
    this.jSend = null;     // série d'envois en cours : { start (données partagées au début), at }
  }

  get on() { return !!this.cfg.folder; }

  readConfig() {
    let c = {};
    try { c = JSON.parse(fs.readFileSync(this.cfgPath, 'utf8')); } catch (e) { /* première fois */ }
    if (!c.device || !c.device.id) c.device = { id: crypto.randomBytes(8).toString('hex'), name: '' };
    return { folder: String(c.folder || ''), device: c.device, base: c.base && c.base.rev ? c.base : null };
  }
  saveConfig() {
    fs.mkdirSync(this.dir, { recursive: true });
    fs.writeFileSync(this.cfgPath, JSON.stringify(this.cfg, null, 2), { mode: 0o600 });
  }
  device() { return { id: this.cfg.device.id, name: this.cfg.device.name || this.computer }; }

  // Dernière version commune avec le dossier : numéro, empreinte, et données partagées (fichier à part, lu à la demande).
  setBase(rev, hash, state) {
    this.cfg.base = { rev, hash, at: Date.now() };
    this.saveConfig();
    if (state === undefined) return;
    fs.writeFileSync(this.basePath, JSON.stringify({ rev, state }), { mode: 0o600 });
  }
  baseState() {
    if (!this.cfg.base) return null;
    try { const b = JSON.parse(fs.readFileSync(this.basePath, 'utf8')); return b && b.rev === this.cfg.base.rev ? b.state : null; } catch (e) { return null; }
  }

  // Démarre les contrôles périodiques et branche l'enregistrement des données.
  start() {
    this.st.onSave = () => this.soon();
    this.tick = setInterval(() => { if (this.on && !this.conflict && !this.timer) this.check(); }, TICK_MS);
    if (this.tick.unref) this.tick.unref();
    if (this.on) this.check();
  }
  stop() { clearInterval(this.tick); clearTimeout(this.timer); this.timer = null; }
  // Après chaque enregistrement : contrôle différé, une seule écriture pour une série de saisies.
  soon() {
    if (!this.on || this.conflict) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { this.timer = null; this.check(); }, SOON_MS);
    if (this.timer.unref) this.timer.unref();
  }
  // À l'arrêt de l'outil : écrit ce qui est en attente.
  flush() { if (this.timer) { clearTimeout(this.timer); this.timer = null; this.check(); } }

  set(state, msg = '') { this.state = state; this.msg = msg; }

  /* ----- configuration ----- */

  suggestion() { return this.oneDriveRoots.length ? path.join(this.oneDriveRoots[0], 'Halo') : ''; }

  // Dossier choisi : chemin complet d'un dossier local, hors du dossier de l'application et de ses données.
  // Inexistant : créé seulement sous OneDrive (sinon, faute de frappe probable).
  resolveFolder(input) {
    const p = String(input || '').trim().replace(/^"|"$/g, '').trim();
    if (!p) throw fail('Indiquez le dossier à synchroniser.');
    if (!path.isAbsolute(p) && !/^[A-Za-z]:[\\/]/.test(p)) throw fail('Indiquez le chemin complet d’un dossier de ce poste (par exemple C:\\Users\\vous\\OneDrive\\Halo).');
    const full = path.resolve(p);
    if (path.dirname(full) === full) throw fail('Choisissez un dossier, pas la racine d’un lecteur.');
    if (underPath(full, this.appRoot) || underPath(full, this.dir)) throw fail('Choisissez un dossier en dehors du dossier de Halo et de ses données.');
    let stat = null;
    try { stat = fs.statSync(full); } catch (e) { /* inexistant */ }
    if (stat && stat.isDirectory()) return full;
    if (stat) throw fail(`Ce chemin n’est pas un dossier : ${full}`);
    if (!this.oneDriveRoots.some(r => underPath(full, r))) throw fail(`Ce dossier n’existe pas : ${full}`);
    fs.mkdirSync(full, { recursive: true });
    return full;
  }

  configure(folder, deviceName) {
    const full = this.resolveFolder(folder);
    const changed = full.toLowerCase() !== this.cfg.folder.toLowerCase();
    this.cfg.folder = full;
    if (changed) { this.cfg.base = null; try { fs.unlinkSync(this.basePath); } catch (e) { /* aucun */ } }    // un autre dossier : repart de zéro
    if (deviceName !== undefined) this.cfg.device.name = String(deviceName).trim().slice(0, 60);
    this.saveConfig();
    this.conflict = null;
    this.set('ok');
    this.check();
    return this.status();
  }
  rename(name) {
    this.cfg.device.name = String(name || '').trim().slice(0, 60);
    this.saveConfig();
    return this.status();
  }
  disable() {
    clearTimeout(this.timer);
    this.timer = null;
    this.cfg.folder = '';
    this.cfg.base = null;
    try { fs.unlinkSync(this.basePath); } catch (e) { /* aucun */ }
    this.conflict = null;
    this.saveConfig();
    this.set('off');
    return this.status();
  }

  /* ----- contrôle ----- */

  file() { return path.join(this.cfg.folder, FILE_NAME); }
  // Version du dossier : { file, text } ; null s'il n'y en a pas ; { corrupt: true, text } si le fichier est illisible.
  readRemote() {
    let text;
    try { text = fs.readFileSync(this.file(), 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
    const f = parseFile(text);
    return f ? { file: f, text } : { corrupt: true, text };
  }

  check(manual = false) {
    if (!this.on) return this.status();
    if (this.conflict) return this.status();
    try {
      if (!fs.existsSync(this.cfg.folder)) throw fail(`Dossier de synchronisation introuvable : ${this.cfg.folder}. OneDrive est-il démarré ?`);
      const remote = this.readRemote();
      const part = sharedPart(this.st.d), hash = hashOf(part), base = this.cfg.base;
      const changed = base ? hash !== base.hash : !isEmptyData(this.st.d);
      if (remote && !remote.corrupt && Number(remote.file.version) > FILE_VERSION) throw fail('Le dossier synchronisé a été écrit par une version plus récente de Halo : mettez Halo à jour sur ce poste.');
      const gone = !remote || remote.corrupt;
      if (gone || (base && remote.file.rev === base.rev)) {
        if (remote && remote.corrupt && !changed && !base) throw fail('Le fichier de synchronisation du dossier est illisible.');
        // Poste vide et rien dans le dossier : rien à écrire (un fichier vide ferait un faux conflit sur l'autre poste).
        if (changed || (gone && base)) this.push(part, hash, remote && !remote.corrupt ? remote.file.rev : '');
        else this.set('ok');
      } else if (!changed) {
        this.apply(remote.file);
        this.log(`données reprises du poste ${remote.file.device && remote.file.device.name} (${remote.file.savedAt})`);
      } else this.diverged(remote);
    } catch (e) {
      this.set('err', e.message);
      this.log('synchronisation entre postes :', e.message);
      if (manual) throw e;
    }
    return this.status();
  }

  // Écriture conditionnelle : refusée si le dossier n'est plus dans la version que ce poste a vue (`expect`, '' : pas de fichier).
  push(part, hash, expect) {
    const file = buildFile(part, expect, this.device());
    const text = JSON.stringify(file);
    if (Buffer.byteLength(text) > MAX_BYTES) throw fail('Données trop volumineuses pour la synchronisation.');
    // Dernier contrôle juste avant d'écrire : un autre poste a-t-il écrit entre-temps ?
    const now = this.readRemote();
    if (now && !now.corrupt && now.file.rev !== expect) return this.diverged(now);
    if (now && now.corrupt) this.copyAside('illisible', now.text);   // fichier abîmé : mis de côté avant d'être remplacé
    const before = this.baseState();
    writeAtomic(this.file(), text);
    this.journalSend(before, part);
    this.setBase(file.rev, hash, part);
    this.at = Date.now();
    this.set('ok');
  }

  // Reprise d'une version : ce qui est propre à ce poste est conservé.
  apply(file) {
    this.record('reprise', safeDiff(sharedPart(this.st.d), file.state), file.device);
    this.st.d = mergeRemote(this.st.d, file.state);
    this.st.migrate();
    this.setBase(file.rev, hashOf(sharedPart(this.st.d)), sharedPart(file.state));
    this.st.save();
    this.at = Date.now();
    this.set('ok');
    this.onApplied(file);
  }

  // Modifications des deux côtés : fusion automatique si elles touchent des éléments différents, sinon conflit à arbitrer.
  diverged(remote) {
    const base = this.baseState();
    if (base) {
      const conflicts = [], theirs = sharedPart(remote.file.state);
      const merged = merge3(base, sharedPart(this.st.d), theirs, '', conflicts);
      if (!conflicts.length) return this.adoptMerge(remote, merged, theirs);
    }
    return this.enterConflict(remote);
  }
  // Données fusionnées : la version commune devient celle de l'autre poste ; ce qui vient de ce poste reste à envoyer
  // (la prochaine vérification l'écrit, puisque les données diffèrent désormais de la version commune).
  adoptMerge(remote, merged, theirs) {
    this.record('fusion', safeDiff(sharedPart(this.st.d), merged), remote.file.device);
    this.st.d = mergeRemote(this.st.d, merged);
    this.st.migrate();
    this.setBase(remote.file.rev, hashOf(theirs), theirs);
    this.st.save();
    this.at = Date.now();
    this.set('ok');
    this.log(`modifications fusionnées avec celles du poste ${remote.file.device && remote.file.device.name}`);
    this.onApplied(remote.file);
    clearTimeout(this.timer); this.timer = null;
    this.check();   // envoie tout de suite le résultat fusionné : l'autre poste le reprendra à son prochain contrôle
  }

  enterConflict(remote) {
    const mine = sharedPart(this.st.d);
    const diff = diffSummary(mine, remote.file.state);
    // Même contenu des deux côtés (les mêmes tickets importés de Jira, par exemple) : pas de conflit.
    if (canon(comparable(mine)) === canon(comparable(sharedPart(remote.file.state)))) {
      this.setBase(remote.file.rev, hashOf(mine), sharedPart(remote.file.state));
      this.at = Date.now();
      return this.set('ok');
    }
    const who = (remote.file.device && remote.file.device.name) || 'inconnu';
    if (!this.conflict || this.conflict.file.rev !== remote.file.rev) this.record('conflit', diff, remote.file.device);
    this.conflict = { file: remote.file, text: remote.text, diff, who };
    clearTimeout(this.timer); this.timer = null;
    this.set('conflict', `Modifications sur ce poste et sur ${who}`);
  }

  // Résolution : 'mine' garde la version de ce poste, 'theirs' prend celle de l'autre ; l'autre est copiée dans « conflits ».
  resolve(side) {
    const c = this.conflict;
    if (!c) throw fail('Aucun conflit à résoudre.');
    if (side !== 'mine' && side !== 'theirs') throw fail('Choix inconnu.');
    const part = sharedPart(this.st.d), base = this.cfg.base;
    let copy;
    if (side === 'mine') copy = this.copyAside(c.who, c.text);
    else copy = this.copyAside(this.device().name, JSON.stringify(buildFile(part, base ? base.rev : null, this.device())));
    this.conflict = null;
    this.record('resolution', [side === 'mine' ? 'Version de ce poste gardée' : `Version de ${c.who} reprise`, `Autre version copiée dans « ${CONFLICT_DIR}/${copy} »`], c.file.device);
    if (side === 'mine') this.push(part, hashOf(part), c.file.rev);
    else this.apply(c.file);
    return { ...this.status(), copy };
  }

  /* ----- versions écartées ----- */

  copyAside(name, text) {
    const dir = path.join(this.cfg.folder, CONFLICT_DIR);
    fs.mkdirSync(dir, { recursive: true });
    const stem = `halo-${safeName(name)}-${stamp()}`;
    let target = path.join(dir, stem + '.json');
    for (let n = 2; fs.existsSync(target); n++) target = path.join(dir, `${stem}-${n}.json`);
    writeAtomic(target, text);
    return path.basename(target);
  }
  listCopies() {
    if (!this.on) return [];
    const dir = path.join(this.cfg.folder, CONFLICT_DIR);
    let names = [];
    try { names = fs.readdirSync(dir).filter(n => /^[A-Za-z0-9._-]+\.json$/.test(n)); } catch (e) { return []; }
    return names.map(name => {
      let f = null;
      try { f = parseFile(fs.readFileSync(path.join(dir, name), 'utf8')); } catch (e) { /* ignoré */ }
      return f ? { name, device: (f.device && f.device.name) || 'inconnu', savedAt: f.savedAt } : null;
    }).filter(Boolean).sort((a, b) => (a.savedAt < b.savedAt ? 1 : -1));
  }
  // Reprend une version écartée : devient une modification de ce poste, envoyée à la prochaine écriture.
  restore(name) {
    if (!this.on) throw fail('Synchronisation entre postes non activée.');
    if (this.conflict) throw fail('Résolvez d’abord le conflit en cours.');
    if (!/^[A-Za-z0-9._-]+\.json$/.test(String(name))) throw fail('Nom de fichier invalide.');
    const file = path.join(this.cfg.folder, CONFLICT_DIR, name);
    let f = null;
    try { f = parseFile(fs.readFileSync(file, 'utf8')); } catch (e) { throw fail('Fichier introuvable.'); }
    if (!f) throw fail('Fichier de synchronisation illisible.');
    const before = this.copyAside(`avant-reprise`, JSON.stringify(buildFile(sharedPart(this.st.d), this.cfg.base && this.cfg.base.rev, this.device())));
    this.record('restauration', [`Version écartée reprise : ${name}`, ...safeDiff(sharedPart(this.st.d), f.state)], f.device);
    this.st.d = mergeRemote(this.st.d, f.state);
    this.st.migrate();
    this.st.save();
    this.onApplied(f);
    return { ...this.status(), before };
  }

  /* ----- journal ----- */

  journalFile(id = this.device().id) { return path.join(this.cfg.folder, JOURNAL_DIR, `${safeName(id)}.json`); }

  // Événements de ce poste : ceux du fichier du dossier (relus une fois), puis tenus en mémoire.
  ownEvents() {
    if (this.jEvents) return this.jEvents;
    let f = null;
    try { f = parseJournal(fs.readFileSync(this.journalFile(), 'utf8')); } catch (e) { /* pas encore de journal */ }
    this.jEvents = f ? f.events : [];
    return this.jEvents;
  }

  // Ajoute un événement au journal de ce poste. Une erreur ici n'interrompt jamais la synchronisation.
  record(kind, detail, peer, replaceLast = false) {
    if (!this.on) return;
    try {
      const ev = { at: new Date().toISOString(), kind, detail: (detail || []).slice(0, 20).map(String) };
      if (peer && peer.name) ev.peer = String(peer.name).slice(0, 60);
      const list = this.ownEvents();
      if (replaceLast && list.length) list[list.length - 1] = ev; else list.push(ev);
      const keep = new Date(Date.now() - JOURNAL_DAYS * 86400000).toISOString();
      this.jEvents = list.filter(x => x.at >= keep).slice(-JOURNAL_MAX);
      fs.mkdirSync(path.join(this.cfg.folder, JOURNAL_DIR), { recursive: true });
      writeAtomic(this.journalFile(), JSON.stringify({ app: 'halo', kind: 'journal', version: 1, device: this.device(), events: this.jEvents }));
    } catch (e) {
      this.log('journal de synchronisation :', e.message);
    }
  }

  // Envoi : les envois rapprochés (moins de 15 minutes) forment une seule ligne, résumée depuis le début de la série.
  journalSend(before, part) {
    const list = this.ownEvents(), last = list[list.length - 1], now = Date.now();
    const group = !!(this.jSend && this.jSend.start && last && last.kind === 'envoi' && now - this.jSend.at < JOURNAL_GROUP_MS);   // le tout premier envoi reste à part
    if (!group) this.jSend = { start: before, at: now };
    else this.jSend.at = now;
    const detail = this.jSend.start ? safeDiff(this.jSend.start, part) : ['Premier envoi des données de ce poste'];
    this.record('envoi', detail.length ? detail : ['Modifications mineures'], null, group);
  }

  // Journal de tous les postes, du plus récent au plus ancien.
  journal(limit = 50) {
    if (!this.on) return { enabled: false, events: [] };
    const n = Math.max(1, Math.min(500, Number(limit) || 50));
    const dir = path.join(this.cfg.folder, JOURNAL_DIR);
    let names = [];
    try { names = fs.readdirSync(dir).filter(x => /^[A-Za-z0-9-]+\.json$/.test(x)); } catch (e) { /* aucun journal */ }
    const me = this.device(), all = [];
    for (const name of names) {
      let f = null;
      try { f = parseJournal(fs.readFileSync(path.join(dir, name), 'utf8')); } catch (e) { /* ignoré */ }
      if (!f) continue;
      const mine = f.device.id === me.id;
      f.events.forEach((ev, i) => all.push({ ...ev, device: mine ? me.name : f.device.name || 'inconnu', mine, i }));
    }
    // À la même milliseconde, l'ordre d'écriture du poste départage.
    all.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : b.i - a.i));
    return { enabled: true, total: all.length, events: all.slice(0, n).map(({ i, ...ev }) => ev) };
  }

  /* ----- état ----- */

  // Résumé joint à l'état de l'application (rafraîchi chaque minute) : seulement ce qu'il faut pour le bandeau.
  brief() {
    return { enabled: this.on, state: this.state, msg: this.msg, at: this.at, conflict: this.conflict ? { who: this.conflict.who, savedAt: this.conflict.file.savedAt, diff: this.conflict.diff } : null };
  }
  status() {
    return { ...this.brief(), folder: this.cfg.folder, suggested: this.suggestion(), computer: this.computer, deviceName: this.cfg.device.name || '', device: this.device(), fileName: FILE_NAME };
  }
}

module.exports = { JOURNAL_DIR, Synchro, SyncError, sharedPart, comparable, mergeRemote, merge3, diffSummary, hashOf, canon, parseFile, buildFile, FILE_NAME, CONFLICT_DIR };
