'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const net = require('node:net');
const R = require('../retro');
const { ParticipantServer } = require('../participants');
const { LiveControl } = require('../live-control');

const mkSrv = async (t, opts = {}) => {
  const srv = new ParticipantServer({ resolve: () => null, save: () => {}, webDir: '.', ...opts });
  const port = await srv.start();
  t.after(() => srv.stop());
  return { srv, port };
};
const connect = port => new Promise((ok, fail) => { const c = net.connect(port, '127.0.0.1', () => { c.resume(); ok(c); }); c.once('error', fail); });
const closed = (c, ms) => new Promise(ok => { const timer = setTimeout(() => ok(false), ms); c.once('close', () => { clearTimeout(timer); ok(true); }); c.on('error', () => {}); });

test('l’écouteur écoute sur la boucle locale par défaut, sur toutes les interfaces seulement si on le demande', async t => {
  const a = await mkSrv(t);
  assert.equal(a.srv.server.address().address, '127.0.0.1');
  const b = await mkSrv(t, { host: '0.0.0.0' });
  assert.equal(b.srv.server.address().address, '0.0.0.0');
});

test('une fois arrêté, plus aucun port participant n’est joignable', async t => {
  const { srv, port } = await mkSrv(t);
  await srv.stop();
  await assert.rejects(connect(port), e => e.code === 'ECONNREFUSED');
});

test('une connexion inactive est coupée après le délai', async t => {
  const { port } = await mkSrv(t, { limits: { inactivityMs: 150 } });
  const c = await connect(port);
  assert.equal(await closed(c, 3000), true);
});

test('une requête dont les en-têtes n’arrivent pas à temps est coupée', async t => {
  const { port } = await mkSrv(t, { limits: { headersTimeout: 200, requestTimeout: 300, checkIntervalMs: 50, inactivityMs: 60000 } });
  const c = await connect(port);
  c.write('GET /p/x/ HTTP/1.1\r\nHost: x\r\n');   // en-têtes jamais terminés (attaque « slowloris »)
  assert.equal(await closed(c, 3000), true);
});

test('au-delà du plafond, les nouvelles connexions sont refusées sans gêner les existantes', async t => {
  const { port } = await mkSrv(t, { limits: { maxConnections: 2, inactivityMs: 60000 } });
  const a = await connect(port), b = await connect(port);
  const c = await connect(port).catch(() => null);
  if (c) assert.equal(await closed(c, 2000), true);
  const reply = new Promise(ok => a.on('data', d => ok(String(d))));
  a.write('GET /p/x/ HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n');
  assert.match(await reply, /^HTTP\/1\.1 404/);
  b.destroy();
});

// ---------- choix de l'interface par LiveControl ----------
const mkCtl = (tunnel) => {
  const s = R.createSession({ name: 'R', sprintId: 1, sprintName: 'S' }, { name: 'D', steps: [{ kind: 'text', title: 'T', minutes: 1 }] });
  const team = { id: 't1', retroSessions: [s] };
  const hosts = [];
  const ctl = new LiveControl({ store: { client: () => ({ teams: [team] }) }, webDir: '.', save: () => {}, tunnel,
    makeServer: o => { hosts.push(o.host); return { start: async () => 4000 + hosts.length, stop: async () => {} }; } });
  return { s, team, ctl, hosts };
};

test('avec le tunnel, l’écouteur reste sur la boucle locale et aucune adresse réseau local n’est annoncée', async () => {
  const { s, team, ctl, hosts } = mkCtl(async () => ({ url: 'https://a-b.trycloudflare.com', stop() {} }));
  const info = await ctl.open('c1', team, s, {});
  assert.deepEqual(hosts, ['127.0.0.1']);
  assert.deepEqual(info.lanUrls, []);
  await ctl.close();
});

test('sans tunnel (réseau local), l’écouteur écoute sur toutes les interfaces', async () => {
  const { s, team, ctl, hosts } = mkCtl(async () => { throw new Error('ne doit pas être appelé'); });
  await ctl.open('c1', team, s, { tunnel: false });
  assert.deepEqual(hosts, ['0.0.0.0']);
  await ctl.close();
});

test('si le tunnel ne démarre pas, l’écouteur passe sur le réseau local pour garder un moyen de rejoindre', async () => {
  const { s, team, ctl, hosts } = mkCtl(async () => { throw new Error('Tunnel indisponible : test'); });
  const info = await ctl.open('c1', team, s, {});
  assert.deepEqual(hosts, ['127.0.0.1', '0.0.0.0']);
  assert.match(info.tunnelError, /Tunnel indisponible/);
  assert.equal(info.publicUrl, null);
  await ctl.close();
});
