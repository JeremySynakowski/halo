'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../retro');
const V = require('../live');
const { ParticipantServer } = require('../participants');

async function boot(t) {
  const s = R.createSession({ name: 'R', sprintId: 1, sprintName: 'S' }, { name: 'D', steps: [{ kind: 'text', title: 'T', minutes: 1 }] });
  const team = { members: [{ id: 'm0', name: 'Sam', active: true }] };
  const code = V.openLive(s);
  const srv = new ParticipantServer({ resolve: () => ({ s, team, code: s.live.code }), save: () => {}, webDir: '.' });
  const port = await srv.start();
  t.after(() => srv.stop());
  const meta = ip => fetch(`http://127.0.0.1:${port}/p/${code}/api/meta`, { headers: ip ? { 'Cf-Connecting-Ip': ip } : {} }).then(r => r.status);
  return { srv, meta };
}

test('un client qui inonde reçoit 429 pendant qu’un autre client (adresse d’origine du tunnel) rejoint normalement', async t => {
  const { meta } = await boot(t);
  let last = 200;
  for (let i = 0; i < 80 && last !== 429; i++) last = await meta('203.0.113.7');
  assert.equal(last, 429);
  assert.equal(await meta('203.0.113.7'), 429);
  assert.equal(await meta('198.51.100.9'), 200);
});

test('l’en-tête d’origine n’est pris en compte que pour une connexion venue de la boucle locale (le tunnel)', async t => {
  const { srv } = await boot(t);
  const req = (addr, ip) => ({ socket: { remoteAddress: addr }, headers: ip ? { 'cf-connecting-ip': ip } : {} });
  assert.equal(srv.clientKey(req('127.0.0.1', '203.0.113.7')), 'a:203.0.113.7');
  assert.equal(srv.clientKey(req('::ffff:127.0.0.1', '2001:db8::1')), 'a:2001:db8::1');
  assert.equal(srv.clientKey(req('192.168.1.20', '203.0.113.7')), 'a:192.168.1.20');   // client direct : en-tête ignoré
  assert.equal(srv.clientKey(req('127.0.0.1', 'pas-une-adresse')), 'a:127.0.0.1');   // en-tête invalide : repli sûr
  assert.equal(srv.clientKey(req('127.0.0.1')), 'a:127.0.0.1');
});

test('la table des compteurs reste de taille bornée, même face à des milliers de clients différents', async t => {
  const { srv } = await boot(t);
  for (let i = 0; i < 5000; i++) srv.limited('a:10.0.' + (i >> 8) + '.' + (i & 255), 60);
  assert.ok(srv.hits.size <= 1001, `taille ${srv.hits.size}`);
});
