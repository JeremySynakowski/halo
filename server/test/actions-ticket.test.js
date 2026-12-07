'use strict';
// Actions de rétro rattachées à un ticket Jira : création, rattachement, clôture synchronisée, réouverture manuelle, refus.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const MockJira = require('./helpers/mock-jira');
const { startHalo, client } = require('./helpers/halo-process');
const SUI = require('../suivi');

async function setup(t) {
  const jira = await MockJira.start();
  const halo = await startHalo();
  t.after(async () => { await halo.stop(); await jira.close(); fs.rmSync(halo.dir, { recursive: true, force: true }); });
  const api = client(halo.url);
  const c = await api('POST', '/clients', { name: 'Client Test', jiraUrl: jira.url, email: 'sam@example.com', token: 'jeton-de-test-1234' });
  const [b] = await api('GET', `/clients/${c.id}/boards`);
  await api('POST', `/clients/${c.id}/teams`, { boardId: b.id, boardName: b.name });
  const actions = async () => (await api('GET', '/state')).active.actions;
  return { jira, api, actions };
}

test('créer le ticket Jira d\'une action : projet du board, contenu, rattachement', async t => {
  const { jira, api, actions } = await setup(t);
  const a = await api('POST', '/actions', { text: 'Écrire la\ndoc de déploiement', owner: 'Alice', due: '2030-02-01', sprintId: 10, sprintName: 'Sprint 10' });
  const done = await api('POST', `/actions/${a.id}/ticket`);
  assert.equal(done.key, 'PAY-101');
  assert.equal(done.ticketStatus, 'À faire');
  assert.equal(done.ticketDone, false);
  assert.equal(jira.created.length, 1);
  const f = jira.created[0];
  assert.equal(f.summary, 'Écrire la doc de déploiement');
  assert.equal(f.issuetype.name, 'Task');
  assert.equal(f.duedate, '2030-02-01');
  assert.deepEqual(f.labels, ['halo', 'retro']);
  assert.match(f.description, /Sprint 10/); assert.match(f.description, /Alice/);
  assert.equal((await actions())[0].key, 'PAY-101');
  await assert.rejects(api('POST', `/actions/${a.id}/ticket`), /déjà rattachée au ticket PAY-101/);
});

test('création refusée par Jira : message clair, action inchangée ; projet réglable', async t => {
  const { jira, api, actions } = await setup(t);
  const a = await api('POST', '/actions', { text: 'Action' });
  jira.ctl.denyCreate = true;
  await assert.rejects(api('POST', `/actions/${a.id}/ticket`), /droit « Créer des tickets »/);
  assert.equal((await actions())[0].key, undefined);
  jira.ctl.denyCreate = false;
  await api('PUT', '/actionjira', { project: 'zzz', type: 'Story' });
  await assert.rejects(api('POST', `/actions/${a.id}/ticket`), /Projet inconnu/);
  await assert.rejects(api('PUT', '/actionjira', { project: 'pas un projet' }), /Clé de projet invalide/);
  await api('PUT', '/actionjira', { project: 'PAY', type: 'Story' });
  const done = await api('POST', `/actions/${a.id}/ticket`);
  assert.equal(jira.created.at(-1).issuetype.name, 'Story');
  assert.equal(done.key, 'PAY-101');
  assert.deepEqual((await api('GET', '/state')).active.actionJira, { project: 'PAY', type: 'Story' });
});

test('une action close ne peut pas créer de ticket', async t => {
  const { api } = await setup(t);
  const a = await api('POST', '/actions', { text: 'Fermée' });
  await api('PUT', `/actions/${a.id}`, { status: 'done' });
  await assert.rejects(api('POST', `/actions/${a.id}/ticket`), /Rouvrez l'action/);
});

test('rattacher un ticket existant, clé invalide, détacher', async t => {
  const { api } = await setup(t);
  const a = await api('POST', '/actions', { text: 'Action' });
  const up = await api('PUT', `/actions/${a.id}`, { key: ' pay-1 ' });
  assert.equal(up.key, 'PAY-1');
  await assert.rejects(api('PUT', `/actions/${a.id}`, { key: '51' }), /Ticket Jira/);
  const off = await api('PUT', `/actions/${a.id}`, { key: '' });
  assert.equal(off.key, undefined); assert.equal(off.ticketStatus, undefined);
});

test('clôture synchronisée : ticket terminé dans Jira → action faite ; réouverture manuelle respectée', async t => {
  const { jira, api, actions } = await setup(t);
  const a = await api('POST', '/actions', { text: 'À boucler' });
  const open = await api('POST', '/actions', { text: 'Toujours ouverte' });
  await api('POST', `/actions/${a.id}/ticket`);
  await api('POST', `/actions/${open.id}/ticket`);   // PAY-102
  await api('POST', '/sync');
  assert.deepEqual((await actions()).map(x => x.status), ['open', 'open']);

  jira.setStatus('PAY-101', 'done');
  await api('POST', '/sync');
  let [x, y] = await actions();
  assert.equal(x.status, 'done'); assert.equal(x.closedByJira, true); assert.match(x.note, /Terminée dans Jira \(PAY-101\)/);
  assert.equal(x.ticketStatus, 'Terminé'); assert.ok(x.closedAt);
  assert.equal(y.status, 'open');

  // Réouverte à la main alors que le ticket reste terminé : pas refermée par la synchronisation.
  await api('PUT', `/actions/${a.id}`, { status: 'open' });
  await api('POST', '/sync');
  [x] = await actions();
  assert.equal(x.status, 'open'); assert.equal(x.closedByJira, false);

  // Le ticket rouvre puis se termine de nouveau : l'action se referme.
  jira.setStatus('PAY-101', 'doing');
  await api('POST', '/sync');
  jira.setStatus('PAY-101', 'done');
  await api('POST', '/sync');
  [x] = await actions();
  assert.equal(x.status, 'done');
});

test('règles pures : applyTicketState, ticketRequest', () => {
  const a = { id: '1', text: ' Une  action ', owner: '', due: 'pas une date', status: 'open', note: 'Note' };
  assert.equal(SUI.applyTicketState(a, { done: true }, '2030-01-01'), false);   // pas de ticket : rien
  SUI.linkTicket(a, 'PAY-9', { summary: 'S', type: 'Task', status: 'À faire', done: false });
  assert.equal(SUI.applyTicketState(a, { summary: 'S', type: 'Task', status: 'À faire', done: false }, '2030-01-01'), false);
  assert.equal(SUI.applyTicketState(a, { summary: 'S', type: 'Task', status: 'Terminé', done: true }, '2030-01-01'), true);
  assert.equal(a.status, 'done'); assert.equal(a.closedAt, '2030-01-01'); assert.equal(a.note, 'Note · Terminée dans Jira (PAY-9)');
  const r = SUI.ticketRequest(a, { teamName: 'Équipe' });
  assert.equal(r.summary, 'Une action'); assert.equal(r.dueDate, '');
  assert.throws(() => SUI.updateAction(a, { key: 'PAY-1' }, '2030-01-02'), /close/);
});
