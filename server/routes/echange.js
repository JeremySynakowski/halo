'use strict';
// Routeur « échange » : export complet d'une équipe ou d'un client (sans le jeton Jira) et import en deux temps (aperçu, puis application).
// Les gestionnaires sont appelés avec `this` = l'App (voir docs/structure-api.md).

const X = require('../echange');
const { bad, notFound } = require('../api-commun');

const slug = s => String(s || 'export').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'export';

// ?scope=team|client (défaut : client), ?client=<id> (défaut : client actif), ?team=<id> (défaut : équipe affichée).
function exportComplet({ res, query }) {
  const scope = query.get('scope') === 'team' ? 'team' : 'client';
  const c = this.st.client(query.get('client') || this.st.d.activeClient);
  if (!c) throw notFound('Client introuvable.');
  let teamId = null, label = c.name;
  if (scope === 'team') {
    teamId = query.get('team') || c.activeTeam;
    const t = (c.teams || []).find(x => x.id === teamId);
    if (!t) throw notFound('Équipe introuvable.');
    label = `${c.name}-${t.name || t.boardName || 'equipe'}`;
  }
  const exp = X.buildExport(c, teamId);
  this.json(res, 200, exp, { 'Content-Disposition': `attachment; filename="halo-${scope === 'team' ? 'equipe' : 'client'}-${slug(label)}.json"` });
}

// Corps : le fichier d'export tel quel (application/octet-stream). ?mode=fusion|remplacement ; sans « apply=1 », aperçu seulement.
function importComplet({ body, query }) {
  if (!Buffer.isBuffer(body) || !body.length) throw bad('Fichier d\'export manquant.');
  const mode = query.get('mode') || 'fusion';
  let parsed;
  try { parsed = X.parseExport(body.toString('utf8')); } catch (e) { throw e instanceof X.ExchangeError ? bad(e.message) : e; }
  const run = fn => { try { return fn(); } catch (e) { throw e instanceof X.ExchangeError ? bad(e.message) : e; } };
  if (query.get('apply') !== '1') return run(() => X.plan(this.st.d, parsed, mode));
  if (this.st.locked) throw bad('Les données sont en lecture seule : importer est impossible pour le moment.');
  run(() => X.plan(this.st.d, parsed, mode));   // valide le mode avant toute écriture
  this.st.save();   // la sauvegarde copie le fichier sur disque : il doit être à jour
  const before = this.backups.snapshot('avant-import');
  if (!before && this.st.d.clients.length) throw bad('Import annulé : la sauvegarde préalable des données n\'a pas pu être faite.');
  const result = run(() => X.apply(this.st.d, parsed, mode));
  this.needJiraRefresh = true;
  this.st.save();
  return { ok: true, before, ...result };
}

module.exports = { routes: [
  ['GET', '/api/export/complet', exportComplet],
  ['POST', '/api/import/complet', importComplet],
] };
