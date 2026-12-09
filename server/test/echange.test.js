'use strict';
// Export et import complets (#104) : logique pure (server/echange.js), puis API sur un vrai serveur Halo.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const X = require('../echange');
const MockJira = require('./helpers/mock-jira');
const { startHalo, client } = require('./helpers/halo-process');

const SECRET = 'jeton-de-test-1234';
const team = (id, name, extra = {}) => ({ id, boardName: name, members: [{ id: 'm' + id, name: 'Sam' }], photos: [{ id: 'p', date: '2026-11-02' }, { id: 'q', replaced: true }], retroSessions: [{ id: 'r' }], retroDecks: [], ...extra });
const data = () => ({ schemaVersion: 1, clients: [{ id: 'c1', name: 'Client', jiraUrl: 'https://x', email: 'a@b.c', tokenEnc: 'b64:SECRET', tokenHint: '…1234', activeTeam: 't1', teams: [team('t1', 'Alpha'), team('t2', 'Beta')] }] });
const roundtrip = exp => X.parseExport(JSON.stringify(exp));

test('export : jamais de jeton, équipe seule ou client entier', () => {
  const d = data();
  const all = X.buildExport(d.clients[0], null);
  const one = X.buildExport(d.clients[0], 't2');
  assert.equal(all.format, 'halo-export');
  assert.equal(all.client.teams.length, 2);
  assert.deepEqual(one.client.teams.map(t => t.id), ['t2']);
  assert.equal(one.scope, 'team');
  for (const e of [all, one]) assert.doesNotMatch(JSON.stringify(e), /SECRET|tokenEnc|tokenHint/);
  assert.equal(d.clients[0].tokenEnc, 'b64:SECRET', 'les données d\'origine ne sont pas touchées');
  assert.throws(() => X.buildExport(d.clients[0], 'nope'), X.ExchangeError);
});

test('import sur des données vides : état équivalent, jeton à ressaisir', () => {
  const src = data();
  const parsed = roundtrip(X.buildExport(src.clients[0], null));
  const dst = { schemaVersion: 1, clients: [], activeClient: '' };
  const p = X.apply(dst, parsed, 'fusion');
  assert.equal(p.client.needsToken, true);
  assert.deepEqual(p.teams.map(t => t.status), ['ajoutee', 'ajoutee']);
  const { tokenEnc, tokenHint, ...imported } = dst.clients[0];
  const original = { ...src.clients[0] };
  delete original.tokenEnc; delete original.tokenHint;
  assert.equal(tokenEnc, '');
  assert.equal(tokenHint, '');
  assert.deepEqual(imported, original);
  assert.equal(dst.activeClient, 'c1');
});

test('aperçu : ne modifie rien ; fusion garde l\'existant, remplacement l\'écrase', () => {
  const dst = data();
  dst.clients[0].teams[0].members = [];                       // l'équipe locale a divergé
  const parsed = roundtrip(X.buildExport(data().clients[0], 't1'));
  const before = JSON.stringify(dst);
  const pf = X.plan(dst, parsed, 'fusion');
  assert.equal(JSON.stringify(dst), before);
  assert.equal(pf.teams[0].status, 'conservee');
  assert.match(pf.teams[0].conflict, /même identifiant/);
  assert.equal(pf.changes, false);
  X.apply(dst, parsed, 'fusion');
  assert.equal(dst.clients[0].teams[0].members.length, 0);
  const pr = X.apply(dst, parsed, 'remplacement');
  assert.equal(pr.teams[0].status, 'remplacee');
  assert.equal(dst.clients[0].teams[0].members.length, 1);
  assert.equal(dst.clients[0].teams.length, 2, 'les autres équipes restent');
  assert.equal(dst.clients[0].tokenEnc, 'b64:SECRET', 'le jeton local est conservé');
  assert.equal(dst.clients[0].email, 'a@b.c');
});

test('conflit d\'identifiant avec une équipe d\'un autre client : ignorée', () => {
  const dst = data();
  const other = { id: 'c2', name: 'Autre', teams: [] };
  const exp = X.buildExport(other, null);
  exp.client.teams = [team('t1', 'Doublon')];
  const p = X.apply(dst, roundtrip(exp), 'remplacement');
  assert.equal(p.teams[0].status, 'ignoree');
  assert.match(p.teams[0].conflict, /Client/);
  assert.equal(dst.clients.find(c => c.id === 'c2').teams.length, 0);
  assert.equal(dst.clients[0].teams[0].boardName, 'Alpha');
});

test('fichier refusé : pas un export, version trop récente, jeton glissé à la main retiré', () => {
  assert.throws(() => X.parseExport('{pas du json'), /pas un export/);
  assert.throws(() => X.parseExport('{"clients":[]}'), /pas un export/);
  const exp = X.buildExport(data().clients[0], null);
  assert.throws(() => X.parseExport(JSON.stringify({ ...exp, schemaVersion: 999 })), /plus récente/);
  assert.throws(() => X.parseExport(JSON.stringify({ ...exp, exportVersion: 2 })), /plus récent/);
  exp.client.tokenEnc = 'b64:PIRATE';
  assert.equal(roundtrip(exp).client.tokenEnc, undefined);
  assert.throws(() => X.plan(data(), roundtrip(exp), 'autre'), /Mode/);
  const abime = X.buildExport(data().clients[0], null);
  abime.client.teams[0].photos = [null];
  assert.throws(() => roundtrip(abime), /invalide/);
});

async function prepare(t) {
  const jira = await MockJira.start();
  const halo = await startHalo();
  const api = client(halo.url);
  const created = await api('POST', '/clients', { name: 'Client Test', jiraUrl: jira.url, email: 'sam@example.com', token: SECRET });
  const boards = await api('GET', `/clients/${created.id}/boards`);
  await api('POST', `/clients/${created.id}/teams`, { boardId: boards[0].id, boardName: boards[0].name });
  await api('POST', '/members', { name: 'Jérémy' });
  t.after(async () => { await halo.stop(); await jira.close(); fs.rmSync(halo.dir, { recursive: true, force: true }); });
  return { halo, api, created };
}
const post = (halo, query, text) => fetch(`${halo.url}/api/import/complet${query}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: text });

test('API : export sans secret, import sur un autre poste avec aperçu et sauvegarde préalable', async t => {
  const a = await prepare(t);
  const r = await fetch(`${a.halo.url}/api/export/complet?scope=client`);
  assert.match(r.headers.get('content-disposition'), /halo-client-client-test\.json/);
  const text = await r.text();
  assert.ok(!text.includes(SECRET) && !/tokenEnc|tokenHint/.test(text), 'aucun secret dans l\'export');
  const one = await (await fetch(`${a.halo.url}/api/export/complet?scope=team`)).json();
  assert.equal(one.scope, 'team');

  const b = await prepare(t);   // « autre poste » : autre client, autres identifiants
  const preview = await (await post(b.halo, '?mode=fusion', text)).json();
  assert.equal(preview.client.existing, false);
  assert.equal(preview.teams[0].status, 'ajoutee');
  assert.equal((await b.api('GET', '/state')).clients.length, 1, 'l\'aperçu n\'écrit rien');

  const done = await (await post(b.halo, '?mode=fusion&apply=1', text)).json();
  assert.equal(done.ok, true);
  assert.match(done.before, /avant-import/);
  const after = await b.api('GET', '/state');
  assert.equal(after.clients.length, 2);
  assert.ok((await b.api('GET', '/sauvegardes')).some(s => s.kind === 'import'));
  assert.ok(!fs.readFileSync(`${b.halo.dir}/donnees.json`, 'utf8').includes('PIRATE'));

  const again = await (await post(b.halo, '?mode=fusion', text)).json();
  assert.equal(again.teams[0].status, 'conservee');
  const bad = await post(b.halo, '?apply=1', '{"x":1}');
  assert.equal(bad.status, 400);
  const mode = await post(b.halo, '?apply=1&mode=zzz', text);
  assert.equal(mode.status, 400);
});
