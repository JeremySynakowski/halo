'use strict';
// Équipe identifiée par une étiquette Jira (#163) : création, unicité, nom d'affichage, migration v2, export/import.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { migrate, SCHEMA_VERSION } = require('../schema');
const X = require('../echange');
const L = require('../logic');
const MockJira = require('./helpers/mock-jira');
const { startHalo, client } = require('./helpers/halo-process');

async function monde(t) {
  const jira = await MockJira.start();
  const halo = await startHalo();
  t.after(async () => { await halo.stop(); await jira.close(); fs.rmSync(halo.dir, { recursive: true, force: true }); });
  const api = client(halo.url);
  const c = await api('POST', '/clients', { name: 'Client Test', jiraUrl: jira.url, email: 'sam@example.com', token: 'jeton-de-test-1234' });
  return { api, c, halo };
}

test('deux équipes sur le même board, étiquettes différentes ; nom d\'affichage par défaut = nom du board', async t => {
  const { api, c } = await monde(t);
  const a = await api('POST', `/clients/${c.id}/teams`, { boardId: 1, boardName: 'Board commun', label: 'equipe-a' });
  const b = await api('POST', `/clients/${c.id}/teams`, { boardId: 1, boardName: 'Board commun', label: 'equipe-b', name: 'Équipe B' });
  assert.notEqual(a.id, b.id);
  assert.deepEqual([a.name, a.label], ['Board commun', 'equipe-a']);
  assert.deepEqual([b.name, b.label, b.boardName], ['Équipe B', 'equipe-b', 'Board commun']);
  const ov = await api('GET', '/teams/overview');
  assert.deepEqual(ov.teams.map(x => x.name).sort(), ['Board commun', 'Équipe B']);
});

test('étiquette refusée si elle contient un espace, trop longue ou déjà prise (casse ignorée)', async t => {
  const { api, c } = await monde(t);
  const post = body => api('POST', `/clients/${c.id}/teams`, { boardId: 1, boardName: 'B', ...body });
  await assert.rejects(post({ label: 'deux mots' }), /espace/);
  await assert.rejects(post({ label: '   ' }), /vide|Étiquette|étiquette/);
  await assert.rejects(post({ label: 'x'.repeat(256) }), /trop longue/);
  await post({ label: 'Alpha', name: 'Alpha' });
  await assert.rejects(api('POST', `/clients/${c.id}/teams`, { boardId: 2, boardName: 'Autre', label: 'ALPHA' }), /déjà utilisée par l'équipe « Alpha »/);
  await post({ label: 'beta' });
  assert.equal((await api('GET', '/teams/overview')).teams.length, 2, 'rien n\'a été créé par les refus');
});

test('API : étiquette facultative, une équipe sans étiquette garde le comportement d\'avant (une par board)', async t => {
  const { api, c } = await monde(t);
  const a = await api('POST', `/clients/${c.id}/teams`, { boardId: 1, boardName: 'Alpha' });
  const b = await api('POST', `/clients/${c.id}/teams`, { boardId: 1, boardName: 'Alpha' });
  assert.equal(a.id, b.id);
  assert.equal(a.label, '');
  assert.equal(a.name, 'Alpha');
});

test('migration v2 : rien n\'est réécrit, rejouable ; une équipe sans étiquette n\'en reçoit pas', () => {
  const d = { schemaVersion: 1, clients: [{ id: 'c', teams: [{ id: 't', boardId: 1, boardName: 'Alpha', subjects: [] }, { id: 'u', boardId: 1, boardName: 'Alpha', label: 'x', name: 'N' }] }] };
  const avant = JSON.stringify(d.clients);
  assert.equal(migrate(d), true);
  assert.equal(d.schemaVersion, SCHEMA_VERSION);
  assert.ok(SCHEMA_VERSION >= 2);
  assert.equal(JSON.stringify(d.clients), avant);
  migrate(d, undefined, { replay: true });
  assert.equal(JSON.stringify(d.clients), avant);
  assert.equal(L.teamName(d.clients[0].teams[0]), 'Alpha');
  assert.equal(L.teamLabel(d.clients[0].teams[0]), '');
});

const eq = (id, o = {}) => ({ id, boardName: 'Board', members: [], photos: [], ...o });
const donnees = () => ({ schemaVersion: 2, clients: [{ id: 'c1', name: 'Client', teams: [eq('t1', { label: 'alpha', name: 'Alpha' })], activeTeam: 't1' }] });

test('export : nom d\'affichage porté par l\'export d\'une équipe, étiquette incluse', () => {
  const d = donnees();
  d.clients[0].teams.push(eq('t2'));
  const e = X.buildExport(d.clients[0], 't2');
  assert.equal(e.client.teams[0].name, 'Board');
  const f = X.buildExport(d.clients[0], 't1');
  assert.deepEqual([f.client.teams[0].name, f.client.teams[0].label], ['Alpha', 'alpha']);
});

test('import : un export d\'avant (sans étiquette ni nom) est accepté tel quel', () => {
  const ancien = { format: 'halo-export', exportVersion: 1, schemaVersion: 1, scope: 'team', exportedAt: '2026-12-01T00:00:00Z', client: { id: 'c9', name: 'Autre', teams: [eq('t9')], activeTeam: 't9' } };
  const dst = { schemaVersion: 2, clients: [], activeClient: '' };
  const p = X.apply(dst, X.parseExport(JSON.stringify(ancien)), 'fusion');
  assert.deepEqual(p.teams.map(x => [x.name, x.status]), [['Board', 'ajoutee']]);
  assert.equal(L.teamLabel(dst.clients[0].teams[0]), '');
});

test('import : étiquette déjà prise dans le même client signalée à l\'aperçu, équipe non importée', () => {
  const dst = donnees();
  const exp = { format: 'halo-export', exportVersion: 1, schemaVersion: 2, scope: 'team', exportedAt: '2026-12-01T00:00:00Z',
    client: { id: 'c1', name: 'Client', teams: [eq('t7', { label: 'ALPHA', name: 'Copie' }), eq('t8', { label: 'beta', name: 'Bêta' })], activeTeam: 't7' } };
  const parsed = X.parseExport(JSON.stringify(exp));
  const p = X.plan(dst, parsed, 'fusion');
  assert.equal(p.teams[0].status, 'ignoree');
  assert.match(p.teams[0].conflict, /étiquette « ALPHA » déjà utilisée par l'équipe « Alpha »/);
  assert.equal(p.teams[1].status, 'ajoutee');
  X.apply(dst, parsed, 'fusion');
  assert.deepEqual(dst.clients[0].teams.map(x => x.id), ['t1', 't8']);
  // Même identifiant d'équipe : ce n'est pas un conflit avec elle-même.
  const memeId = X.parseExport(JSON.stringify({ ...exp, client: { ...exp.client, teams: [eq('t1', { label: 'alpha', name: 'Alpha' })] } }));
  assert.equal(X.plan(dst, memeId, 'fusion').teams[0].status, 'conservee');
  assert.equal(X.plan(dst, memeId, 'remplacement').teams[0].status, 'remplacee');
});

test('synchro entre postes : étiquette et nom comptent dans la signature de profil', () => {
  const { diffSummary } = require('../synchro');
  const base = () => ({ clients: [{ id: 'c', name: 'C', teams: [{ id: 't', boardId: 1, boardName: 'B' }] }] });
  const a = base(), b = base();
  assert.deepEqual(diffSummary(a, b), []);
  b.clients[0].teams[0].label = 'alpha';
  assert.deepEqual(diffSummary(a, b), ['1 profil client']);
  const c = base(); c.clients[0].teams[0].name = 'Autre nom';
  assert.deepEqual(diffSummary(a, c), ['1 profil client']);
});

test('création rejouée (double clic) : même board et même étiquette renvoient l\'équipe existante', async t => {
  const { api, c } = await monde(t);
  const a = await api('POST', `/clients/${c.id}/teams`, { boardId: 1, boardName: 'B', label: 'alpha' });
  const b = await api('POST', `/clients/${c.id}/teams`, { boardId: 1, boardName: 'B', label: 'Alpha' });
  assert.equal(a.id, b.id);
  assert.equal((await api('GET', '/teams/overview')).teams.length, 1);
});

test('import : deux équipes de l\'export avec la même étiquette ; en remplacement, l\'équipe remplacée libère la sienne', () => {
  const exp = ts => X.parseExport(JSON.stringify({ format: 'halo-export', exportVersion: 1, schemaVersion: 2, scope: 'client', exportedAt: '2026-12-01T00:00:00Z',
    client: { id: 'c1', name: 'Client', teams: ts, activeTeam: ts[0].id } }));
  const dst = donnees();
  const doublons = exp([eq('t5', { label: 'gamma' }), eq('t6', { label: 'GAMMA', name: 'Copie' })]);
  const p = X.plan(dst, doublons, 'fusion');
  assert.deepEqual(p.teams.map(x => x.status), ['ajoutee', 'ignoree']);
  assert.match(p.teams[1].conflict, /de cet export/);
  // t1 existe avec l'étiquette « alpha » : l'export la remplace en gardant la même étiquette, sans conflit avec elle-même.
  const remplace = exp([eq('t1', { label: 'alpha', name: 'Alpha v2' })]);
  assert.equal(X.plan(dst, remplace, 'remplacement').teams[0].status, 'remplacee');
  // Une équipe de l'export reprend l'étiquette d'une équipe locale que le même export remplace par une autre étiquette.
  const echange = exp([eq('t1', { label: 'delta' }), eq('t3', { label: 'alpha' })]);
  assert.deepEqual(X.plan(dst, echange, 'remplacement').teams.map(x => x.status), ['remplacee', 'ajoutee']);
  assert.deepEqual(X.plan(dst, echange, 'fusion').teams.map(x => x.status), ['conservee', 'ignoree']);
});
