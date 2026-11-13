'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../retro');
const { LiveControl } = require('../live-control');

test('si le tunnel s\u2019arrête en cours de séance, le SM en est informé (adresse publique retirée, message affiché)', async () => {
  const s = R.createSession({ name: 'R', sprintId: 1, sprintName: 'S' }, { name: 'D', steps: [{ kind: 'text', title: 'T', minutes: 1 }] });
  const team = { id: 't1', retroSessions: [s] };
  const store = { client: () => ({ teams: [team] }) };
  let onExit;
  const ctl = new LiveControl({ store, webDir: '.', save: () => {},
    tunnel: async o => { onExit = o.onExit; return { url: 'https://x-y.trycloudflare.com', stop() {} }; },
    makeServer: () => ({ start: async () => 4321, stop: async () => {} }) });
  const info = await ctl.open('c1', team, s, {});
  assert.match(info.publicUrl, /^https:\/\/x-y\.trycloudflare\.com\/p\//);
  onExit();
  const after = ctl.info();
  assert.equal(after.open, true); assert.equal(after.publicUrl, null);
  assert.match(after.tunnelError, /Tunnel indisponible|arrêté/);
  await ctl.close();
});

// ---------- séance daily (météo du matin) ----------
const L = require('../logic');
const mkDaily = () => {
  const team = { id: 't1', members: [], retroSessions: [], daily: { date: L.dateStr(new Date()), personal: {}, absent: {}, keyPoints: '' } };
  const store = { client: () => ({ teams: [team] }) };
  const stops = [];
  const ctl = new LiveControl({ store, webDir: '.', save: () => {},
    tunnel: async () => ({ url: 'https://d-e.trycloudflare.com', stop() { stops.push(1); } }),
    makeServer: () => ({ start: async () => 4322, stop: async () => {} }) });
  return { team, ctl, stops };
};

test('openDaily ouvre le lien : adresse publique, kind daily, code dans t.daily.live', async () => {
  const { team, ctl } = mkDaily();
  const info = await ctl.openDaily('c1', team, {});
  assert.match(info.publicUrl, /^https:\/\/d-e\.trycloudflare\.com\/p\//);
  const cur = ctl.resolve();
  assert.equal(cur.kind, 'daily'); assert.equal(cur.s, team.daily); assert.equal(cur.code, team.daily.live.code);
  assert.equal(ctl.isDailyOpen('t1'), true); assert.equal(ctl.isDailyOpen('autre'), false);
  await ctl.close();
});

test('une seule séance à la fois : météo puis rétro, et inversement, refusent avec le bon message', async () => {
  const { team, ctl } = mkDaily();
  const s = R.createSession({ name: 'R', sprintId: 1, sprintName: 'S' }, { name: 'D', steps: [{ kind: 'text', title: 'T', minutes: 1 }] });
  team.retroSessions.push(s);
  await ctl.openDaily('c1', team, {});
  await assert.rejects(ctl.open('c1', team, s, {}), e => e.status === 409 && /météo du matin est déjà ouverte/.test(e.message));
  await ctl.close();
  await ctl.open('c1', team, s, {});
  await assert.rejects(ctl.openDaily('c1', team, {}), e => e.status === 409 && /séance de rétrospective est déjà ouverte/.test(e.message));
  await ctl.close();
});

test('sweep ferme le lien et le tunnel quand la journée a changé', async () => {
  const { team, ctl, stops } = mkDaily();
  await ctl.openDaily('c1', team, {});
  await ctl.sweep();
  assert.equal(ctl.info().open, true);
  team.daily.date = '2000-01-01';
  assert.equal(ctl.resolve(), null);
  await ctl.sweep();
  assert.equal(ctl.info().open, false); assert.equal(stops.length, 1);
});

test('closeIfDaily ne ferme que le daily de la bonne équipe, jamais une rétro', async () => {
  const { team, ctl } = mkDaily();
  await ctl.openDaily('c1', team, {});
  await ctl.closeIfDaily('autre');
  assert.equal(ctl.info().open, true);
  await ctl.closeIfDaily('t1');
  assert.equal(ctl.info().open, false); assert.equal(team.daily.live.open, false);
  const s = R.createSession({ name: 'R', sprintId: 1, sprintName: 'S' }, { name: 'D', steps: [{ kind: 'text', title: 'T', minutes: 1 }] });
  team.retroSessions.push(s);
  await ctl.open('c1', team, s, {});
  await ctl.closeIfDaily('t1');
  assert.equal(ctl.info().open, true);
  await ctl.close();
});
