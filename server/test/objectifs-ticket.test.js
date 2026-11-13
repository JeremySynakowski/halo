'use strict';
// Objectifs rattachés à un ticket Jira par leur clé (création, modification, détachement, clé invalide).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const MockJira = require('./helpers/mock-jira');
const { startHalo, client } = require('./helpers/halo-process');

test('objectif rattaché à un ticket Jira', async t => {
  const jira = await MockJira.start();
  const halo = await startHalo();
  t.after(async () => { await halo.stop(); await jira.close(); fs.rmSync(halo.dir, { recursive: true, force: true }); });
  const api = client(halo.url);
  const c = await api('POST', '/clients', { name: 'Client Test', jiraUrl: jira.url, email: 'sam@example.com', token: 'jeton-de-test-1234' });
  const [b] = await api('GET', `/clients/${c.id}/boards`);
  await api('POST', `/clients/${c.id}/teams`, { boardId: b.id, boardName: b.name });

  const o1 = await api('POST', '/objectives', { title: 'A', dueDate: '2030-01-10', jiraKey: ' scrum-51 ' });
  const o2 = await api('POST', '/objectives', { title: 'B', dueDate: '2030-01-10' });
  assert.equal(o1.jiraKey, 'SCRUM-51');
  assert.equal(o2.jiraKey, undefined);

  const up = await api('PUT', `/objectives/${o2.id}`, { jiraKey: 'SCRUM-51' });
  assert.equal(up.jiraKey, 'SCRUM-51');
  assert.equal(up.history.at(-1).field, 'ticket Jira');

  const st = await api('GET', '/state');
  assert.deepEqual(st.active.objectives.filter(o => o.jiraKey === 'SCRUM-51').map(o => o.title).sort(), ['A', 'B']);

  const off = await api('PUT', `/objectives/${o2.id}`, { jiraKey: '' });
  assert.equal(off.jiraKey, undefined);
  await assert.rejects(api('PUT', `/objectives/${o2.id}`, { jiraKey: 'pas une clé' }), /Clé Jira invalide/);
  await assert.rejects(api('POST', '/objectives', { title: 'C', dueDate: '2030-01-10', jiraKey: '51' }), /Clé Jira invalide/);
});
