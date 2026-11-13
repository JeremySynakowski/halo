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

  const o1 = await api('POST', '/objectives', { title: 'A', dueDate: '2030-01-10', jiraKey: ' pay-1 ' });
  const o2 = await api('POST', '/objectives', { title: 'B', dueDate: '2030-01-10' });
  assert.equal(o1.jiraKey, 'PAY-1');
  assert.equal(o1.jiraSummary, 'Paiement en un clic');
  assert.equal(o2.jiraKey, undefined);

  const up = await api('PUT', `/objectives/${o2.id}`, { jiraKey: 'PAY-1' });
  assert.equal(up.jiraKey, 'PAY-1');
  assert.equal(up.history.at(-1).field, 'ticket Jira');

  const st = await api('GET', '/state');
  assert.deepEqual(st.active.objectives.filter(o => o.jiraKey === 'PAY-1').map(o => o.title).sort(), ['A', 'B']);

  const off = await api('PUT', `/objectives/${o2.id}`, { jiraKey: '' });
  assert.equal(off.jiraKey, undefined);
  await assert.rejects(api('PUT', `/objectives/${o2.id}`, { jiraKey: 'pas une clé' }), /Clé Jira invalide/);
  await assert.rejects(api('POST', '/objectives', { title: 'C', dueDate: '2030-01-10', jiraKey: '51' }), /Clé Jira invalide/);

  // Libellé du ticket : consultable, et avec son type (couleur de la clé)
  assert.deepEqual(await api('GET', '/jira/issue?key=pay-2'), { key: 'PAY-2', summary: 'Reçu par email', type: 'Story' });
  await assert.rejects(api('GET', '/jira/issue?key=ZZZ-9'), /introuvable/);
  assert.equal(o1.jiraType, 'Story');

  // L'objectif du sprint importé de Jira ne se rattache pas à un ticket
  await api('POST', '/sync');
  const goal = (await api('GET', '/state')).active.objectives.find(o => o.jiraSprintId);
  assert.ok(goal);
  await assert.rejects(api('PUT', `/objectives/${goal.id}`, { jiraKey: 'PAY-1' }), /ne peut pas être rattaché/);
  await assert.rejects(api('DELETE', `/objectives/${goal.id}`), /ne peut pas être supprimé/);
  await assert.rejects(api('PUT', `/objectives/${goal.id}`, { title: 'Autre libellé' }), /modifiez-le dans Jira/);

  // Impediments : même rattachement (libellé et type lus dans Jira)
  const imp = await api('POST', '/impediments', { text: 'Recette indisponible', key: 'pay-3' });
  assert.equal(imp.key, 'PAY-3');
  assert.equal(imp.jiraSummary, 'Arrondi des centimes');
  assert.equal(imp.jiraType, 'Bug');
  const snap = (await api('GET', '/state')).active.impediments.find(x => x.id === imp.id);
  assert.equal(snap.jiraType, 'Bug');
});
