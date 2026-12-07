'use strict';
// Vue d'ensemble des équipes d'un client : calculs purs, puis routes avec le faux Jira (synchronisation de toutes les équipes).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const EQ = require('../equipes');
const MockJira = require('./helpers/mock-jira');
const { startHalo, client } = require('./helpers/halo-process');

const NOW = new Date('2026-12-09T10:00:00');   // mercredi
const TODAY = '2026-12-09';
const s = (id, o = {}) => ({ id, jiraKey: 'PAY-' + id, jiraType: 'Story', title: 'S' + id, status: 'actif', weather: 'soleil', sprintIds: [1], ...o });

test('overview : santé du jour, sprint, suivi, signaux', () => {
  const t = { id: 't1', boardName: 'Alpha', lastSync: '2026-12-09T08:00:00Z', lastSyncError: '',
    sprint: { id: 1, name: 'Sprint 1', start: '2026-12-07', end: '2026-12-18' },
    subjects: [s('1', { weather: 'orage', jiraPoints: 5 }), s('2', { weather: 'brouillard', jiraPoints: 3 }), s('3', { jiraPoints: 2, jiraDone: true, jiraClosedAt: '2026-12-08' }),
      s('4', { weather: 'orage', jiraType: 'Sous-tâche' }), s('5', { weather: 'orage', sprintIds: [99] })],
    members: [{ id: 'm1', name: 'Léa', active: true }, { id: 'm2', name: 'Sam', active: true }],
    daily: { date: TODAY, personal: { m1: { weather: 'soleil' } }, absent: {} }, photos: [],
    impediments: [{ id: 'i1', text: 'x', openedAt: '2026-12-01', resolvedAt: '' }, { id: 'i2', text: 'y', openedAt: TODAY, resolvedAt: '' }, { id: 'i3', text: 'z', openedAt: '2026-12-01', resolvedAt: '2026-12-02' }],
    actions: [{ id: 'a1', status: 'open', due: '2026-12-01' }, { id: 'a2', status: 'open', due: '' }, { id: 'a3', status: 'done', due: '2026-12-01' }],
    objectives: [{ id: 'o1', title: 'Échu', dueDate: '2026-12-08' }] };
  const o = EQ.overview(t, NOW);
  assert.equal(o.name, 'Alpha');
  assert.deepEqual(o.health, { photoToday: false, avg: 4, responses: 1, present: 2, orage: 1, brouillard: 1 });
  assert.equal(o.sprint.name, 'Sprint 1'); assert.equal(o.sprint.tickets, 3); assert.equal(o.sprint.ticketsDone, 1);
  assert.deepEqual(o.sprint.points, { total: 10, remaining: 8 });
  assert.equal(o.sprint.daysLeft, 7);
  assert.deepEqual(o.suivi, { impediments: 2, staleImpediments: 1, actions: 2, lateActions: 1 });
  assert.equal(o.signals.count, 1, 'l’objectif échu');
  assert.ok(!JSON.stringify(o).includes('Léa'), 'aucun nom de personne');
});

test('overview : daily d’un autre jour, sans sprint, photo du jour ; l’équipe n’est pas modifiée', () => {
  const t = { id: 't2', boardName: 'Bêta', sprint: null, subjects: [], members: [{ id: 'm1', name: 'Léa', active: true }],
    daily: { date: '2026-12-08', personal: { m1: { weather: 'orage' } }, absent: {} }, photos: [] };
  const before = JSON.stringify(t);
  const o = EQ.overview(t, NOW);
  assert.equal(o.health.avg, null); assert.equal(o.health.responses, 0); assert.equal(o.health.present, 1);
  assert.equal(o.sprint, null);
  assert.equal(JSON.stringify(t), before);
  t.photos = [{ date: TODAY, replaced: false, team: { avg: 2.5 } }];
  assert.equal(EQ.overview(t, NOW).health.photoToday, true);
  assert.equal(EQ.overview(t, NOW).health.avg, 2.5);
});

test('routes : vue d’ensemble et synchronisation de toutes les équipes sans changer l’équipe affichée', async t => {
  const jira = await MockJira.start();
  jira.ctl.extraBoards = [{ id: 2, name: 'Équipe Deux', type: 'scrum' }, { id: 3, name: 'Équipe Trois', type: 'scrum' }];
  const halo = await startHalo();
  t.after(async () => { await halo.stop(); await jira.close(); fs.rmSync(halo.dir, { recursive: true, force: true }); });
  const api = client(halo.url);
  const c = await api('POST', '/clients', { name: 'Client Test', jiraUrl: jira.url, email: 'sam@example.com', token: 'jeton-de-test-1234' });
  const boards = await api('GET', `/clients/${c.id}/boards`);
  for (const b of boards) await api('POST', `/clients/${c.id}/teams`, { boardId: b.id, boardName: b.name });
  const st = await api('GET', '/state');
  const activeId = st.active.teamInfo.id;

  let ov = await api('GET', '/teams/overview');
  assert.equal(ov.teams.length, 3);
  assert.equal(ov.teams[0].active, true, 'l’équipe affichée en premier');
  assert.equal(ov.teams[0].id, activeId);

  jira.ctl.failBoard = 3;
  const r = await api('POST', '/teams/sync-all');
  assert.deepEqual(r.results.map(x => [x.name, x.ok]).sort(), [['Équipe Deux', true], ['Équipe Test', true], ['Équipe Trois', false]]);
  ov = r;
  const deux = ov.teams.find(x => x.name === 'Équipe Deux');
  assert.equal(deux.sprint.name, 'Sprint 10');
  assert.equal(deux.sprint.tickets, 4);
  assert.ok(deux.lastSync);
  assert.match(ov.teams.find(x => x.name === 'Équipe Trois').lastSyncError, /échec/);
  assert.equal((await api('GET', '/state')).active.teamInfo.id, activeId, 'l’équipe affichée n’a pas changé');
});
