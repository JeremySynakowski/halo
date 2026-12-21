'use strict';
// Export et import complets d'une équipe ou d'un client (ticket #104).
//  - l'export est un fichier JSON versionné (`format`, `exportVersion`, `schemaVersion`) : un client « enveloppe » et ses équipes ;
//  - le jeton d'API Jira n'y figure jamais (`tokenEnc`, `tokenHint`) : il est à ressaisir après import ;
//  - l'import se fait en deux temps : `plan` (aperçu, ne touche à rien) puis `apply` (même calcul, appliqué aux données) ;
//  - l'export est une copie de restauration : il garde l'identité des auteurs et des votants, comme donnees.json (ADR 0004) ;
//  - modes : « fusion » ajoute ce qui manque et garde l'existant en cas de conflit ; « remplacement » écrase ce qui a le même identifiant.

const { SCHEMA_VERSION, migrate, validate, versionOf } = require('./schema');

const FORMAT = 'halo-export';
const EXPORT_VERSION = 1;
const SECRET_KEYS = ['tokenEnc', 'tokenHint'];
const MODES = ['fusion', 'remplacement'];

class ExchangeError extends Error {}

const clone = v => JSON.parse(JSON.stringify(v));
const stripSecrets = c => { for (const k of SECRET_KEYS) delete c[k]; return c; };
const { teamName, sameLabel } = require('./logic/base');

// Construit l'export d'un client entier (teamId absent) ou d'une seule de ses équipes.
function buildExport(clientData, teamId, now = new Date()) {
  const c = stripSecrets(clone(clientData));
  let scope = 'client';
  if (teamId) {
    const t = (c.teams || []).find(x => x.id === teamId);
    if (!t) throw new ExchangeError('Équipe introuvable.');
    t.name = teamName(t);   // l'export porte le nom d'affichage
    c.teams = [t];
    c.activeTeam = t.id;
    scope = 'team';
  }
  return { format: FORMAT, exportVersion: EXPORT_VERSION, schemaVersion: SCHEMA_VERSION, scope, exportedAt: now.toISOString(), client: c };
}

// Lit un fichier d'export : forme, version, migrations. Renvoie { client, scope } prêts à être comparés aux données.
function parseExport(text) {
  let exp;
  try { exp = JSON.parse(text); } catch (e) { throw new ExchangeError('Ce fichier n\'est pas un export Halo (JSON illisible).'); }
  if (!exp || typeof exp !== 'object' || exp.format !== FORMAT || !exp.client || typeof exp.client !== 'object' || Array.isArray(exp.client)) {
    throw new ExchangeError('Ce fichier n\'est pas un export Halo.');
  }
  if (!Number.isInteger(exp.exportVersion) || exp.exportVersion < 1 || exp.exportVersion > EXPORT_VERSION) {
    throw new ExchangeError('Format d\'export plus récent que cette version de Halo : mettez Halo à jour avant d\'importer.');
  }
  if (versionOf(exp) > SCHEMA_VERSION) throw new ExchangeError('Ce fichier vient d\'une version de Halo plus récente : mettez Halo à jour avant d\'importer.');
  const wrap = { schemaVersion: versionOf(exp), clients: [exp.client] };
  const { errors } = validate(wrap);
  if (errors.length) throw new ExchangeError(`Export abîmé : ${errors.slice(0, 3).join(' ; ')}.`);
  try { migrate(wrap); } catch (e) { throw new ExchangeError(`Mise à jour du format de l'export impossible (${e.message}).`); }
  const client = stripSecrets(wrap.clients[0]);
  if (!client.id || typeof client.id !== 'string') throw new ExchangeError('Export sans identifiant de client.');
  client.teams = client.teams || [];
  if (client.teams.some(t => !t || typeof t !== 'object' || Array.isArray(t) || !t.id)) throw new ExchangeError('Export abîmé : une équipe n\'a pas d\'identifiant.');
  for (const t of client.teams) {
    for (const k of ['subjects', 'members', 'photos', 'retroSessions', 'retroTemplates', 'retroDecks']) {
      if (t[k] !== undefined && (!Array.isArray(t[k]) || t[k].some(x => !x || typeof x !== 'object' || Array.isArray(x)))) throw new ExchangeError(`Export abîmé : « ${k} » de l'équipe ${teamName(t)} est invalide.`);
    }
  }
  return { client, scope: exp.scope === 'team' ? 'team' : 'client' };
}

// Ce que l'import ferait, sans rien modifier. Statuts d'une équipe : ajoutee, remplacee, conservee (fusion, déjà là), ignoree (identifiant pris par un autre client).
function plan(data, parsed, mode) {
  if (!MODES.includes(mode)) throw new ExchangeError('Mode d\'import inconnu : « fusion » ou « remplacement ».');
  const { client } = parsed;
  const existing = data.clients.find(c => c.id === client.id) || null;
  const owner = id => data.clients.find(c => (c.teams || []).some(t => t.id === id));
  const accepted = [];   // étiquettes déjà retenues plus haut dans ce même import
  const teams = client.teams.map(t => {
    const base = { id: t.id, name: teamName(t), label: t.label || '', members: (t.members || []).length, photos: (t.photos || []).filter(p => !p.replaced).length, retros: (t.retroSessions || []).length, supports: (t.retroDecks || []).length };
    const o = owner(t.id);
    // Étiquette déjà prise, dans le même client, par une autre équipe : l'importer donnerait deux équipes de même étiquette.
    // En remplacement, une équipe de l'export qui en remplace une locale libère son étiquette.
    const replaced = id => mode === 'remplacement' && client.teams.some(x => x.id === id);
    const taken = t.label && ((existing && (existing.teams || []).find(x => x.id !== t.id && !replaced(x.id) && sameLabel(x.label, t.label)))
      || accepted.find(x => sameLabel(x.label, t.label)));
    if (taken && !(o && o.id === client.id && mode !== 'remplacement')) return { ...base, status: 'ignoree', conflict: `étiquette « ${t.label} » déjà utilisée par l'équipe « ${teamName(taken)} » ${taken.fromExport ? 'de cet export' : 'de ce client'}` };
    if (t.label && !(o && o.id !== client.id)) accepted.push({ label: t.label, name: teamName(t), fromExport: true });
    if (o && o.id !== client.id) return { ...base, status: 'ignoree', conflict: `identifiant déjà utilisé par l'équipe d'un autre client (« ${o.name} »)` };
    if (o) return mode === 'remplacement' ? { ...base, status: 'remplacee', conflict: 'une équipe de même identifiant existe : elle sera remplacée' } : { ...base, status: 'conservee', conflict: 'une équipe de même identifiant existe : elle est conservée' };
    return { ...base, status: 'ajoutee' };
  });
  const out = { mode, scope: parsed.scope, client: { id: client.id, name: client.name || '', existing: !!existing, needsToken: !existing }, teams };
  const warnings = [];
  if (existing && existing.name !== client.name) warnings.push(`Le client existant s'appelle « ${existing.name} », l'export « ${client.name} ».`);
  if (!existing) warnings.push('Le jeton Jira n\'est pas dans l\'export : à ressaisir dans Paramètres → Profils client après l\'import.');
  out.warnings = warnings;
  out.changes = teams.some(t => t.status === 'ajoutee' || t.status === 'remplacee') || !existing;
  return out;
}

// Applique l'import aux données (l'appelant a déjà sauvegardé et enregistrera). Renvoie le plan appliqué.
function apply(data, parsed, mode) {
  const p = plan(data, parsed, mode);
  const { client } = parsed;
  let target = data.clients.find(c => c.id === client.id);
  if (!target) {
    target = { ...clone(client), teams: [], tokenEnc: '', tokenHint: '', activeTeam: '' };
    data.clients.push(target);
  } else if (mode === 'remplacement') {
    if (client.name) target.name = client.name;   // jamais l'URL, l'adresse ni le jeton : ils vont ensemble et restent ceux de ce poste
  }
  target.teams = target.teams || [];
  for (const row of p.teams) {
    if (row.status === 'ignoree' || row.status === 'conservee') continue;
    const t = clone(client.teams.find(x => x.id === row.id));
    const i = target.teams.findIndex(x => x.id === row.id);
    if (i >= 0) target.teams[i] = t; else target.teams.push(t);
  }
  if (!target.teams.some(t => t.id === target.activeTeam)) target.activeTeam = (target.teams[0] || {}).id || '';
  if (!data.activeClient) data.activeClient = target.id;
  return p;
}

module.exports = { buildExport, parseExport, plan, apply, ExchangeError, FORMAT, EXPORT_VERSION, MODES };
