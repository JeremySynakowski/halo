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
