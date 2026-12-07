'use strict';
// Équipes Kanban : découpage en périodes (calculs purs), puis synchronisation d'un board sans sprints avec le faux Jira.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const KB = require('../kanban');
const L = require('../logic');
const MockJira = require('./helpers/mock-jira');
const { startHalo, client } = require('./helpers/halo-process');

const CFG = { weeks: 2, start: '2026-11-30' };   // lundi

test('période en cours : début, fin au dernier jour ouvré, identifiant négatif stable, nom lisible', () => {
  const p = KB.periodAt(CFG, '2026-12-09');
  assert.deepEqual(p, { id: -20261130, name: 'Période du 30 nov. au 11 déc.', state: 'active', start: '2026-11-30', end: '2026-12-11', goal: '', kanban: true });
  assert.equal(KB.periodAt(CFG, '2026-12-13').start, '2026-11-30', 'le week-end de fin appartient encore à la période');
  assert.equal(KB.periodAt(CFG, '2026-12-14').start, '2026-12-14');
  assert.equal(KB.periodAt(CFG, '2026-11-01').start, '2026-11-30', 'avant le découpage : la première période');
  assert.equal(KB.periodAt({ weeks: 1, start: '2026-12-07' }, '2026-12-09').end, '2026-12-11');
});

test('liste des périodes, période par identifiant, réglage invalide', () => {
  const list = KB.periods(CFG, '2026-12-30');
  assert.deepEqual(list.map(p => [p.start, p.state]), [['2026-12-28', 'active'], ['2026-12-14', 'closed'], ['2026-11-30', 'closed']]);
  assert.equal(KB.periods(CFG, '2027-06-01', 4).length, 4);
  assert.equal(KB.periodById(CFG, -20261214, '2026-12-30').state, 'closed');
  assert.equal(KB.periodById(CFG, -20261215, '2026-12-30'), null, 'hors du découpage');
  assert.equal(KB.periodById(CFG, 10, '2026-12-30'), null, 'un identifiant de sprint Jira');
  assert.equal(KB.selected(CFG, 10, '2026-12-30').start, '2026-12-28', 'sprint inconnu : la période en cours');
  assert.equal(KB.clean({ weeks: 5, start: '2026-11-30' }), null);
  assert.equal(KB.clean({ weeks: 2, start: '2026-02-30' }), null);
  assert.deepEqual(KB.defaults('2026-12-10'), { weeks: 2, start: '2026-12-07' });
});

test('synchronisation d’une période : ni objectif de sprint, ni date cible imposée, ni burndown', () => {
  const t = { id: 't', subjects: [], members: [], objectives: [] };
  const p = KB.periodAt(CFG, '2026-12-09');
  L.applySync(t, 'https://jira.test', p, [{ key: 'K-1', type: 'Story', summary: 'Un', status: 'En cours', statusCategory: 'indeterminate', points: 3 }]);
  assert.equal(t.subjects[0].targetDate, '');
  assert.deepEqual(t.subjects[0].sprintIds, [-20261130]);
  assert.equal((t.objectives || []).length, 0);
  assert.equal(L.burndown(t.subjects, p, '2026-12-09'), null);
});

test('routes : board Kanban suivi par périodes, board sans sprints reconnu, retour aux sprints', async t => {
  const jira = await MockJira.start();
  const old = new Date(); old.setDate(old.getDate() - 60);
  jira.ctl.kanban = {
    2: [jira.issue(20, 'KAN-1', 'Story', 'En cours', 'doing', 3, 'Alice Martin'), jira.issue(21, 'KAN-2', 'Story', 'Dans le backlog', 'todo', null, ''),
      jira.issue(22, 'KAN-3', 'Story', 'Terminé cette période', 'done', 2, 'Bruno Leroy'), jira.issue(23, 'KAN-4', 'Story', 'Terminé il y a longtemps', 'done', 5, '', old.toISOString())],
    3: [jira.issue(30, 'SIM-1', 'Bug', 'Projet géré par l’équipe', 'doing', null, '')],
  };
  jira.ctl.extraBoards = [{ id: 2, name: 'Flux', type: 'kanban' }, { id: 3, name: 'Simple', type: 'simple' }];
  const halo = await startHalo();
  t.after(async () => { await halo.stop(); await jira.close(); fs.rmSync(halo.dir, { recursive: true, force: true }); });
  const api = client(halo.url);
  const c = await api('POST', '/clients', { name: 'Client Test', jiraUrl: jira.url, email: 'sam@example.com', token: 'jeton-de-test-1234' });
  const boards = await api('GET', `/clients/${c.id}/boards`);
  assert.deepEqual(boards.map(b => b.type), ['scrum', 'kanban', 'simple'], 'les boards Kanban sont proposés');

  // Board Kanban : suivi par périodes dès l'ajout.
  const ti = await api('POST', `/clients/${c.id}/teams`, { boardId: 2, boardName: 'Flux', boardType: 'kanban' });
  assert.equal(ti.kanban.weeks, 2);
  await api('POST', '/sync');
  let st = await api('GET', '/state');
  assert.equal(st.active.sprint.kanban, true);
  assert.match(st.active.sprint.name, /^Période du /);
  const keys = st.active.subjects.filter(s => s.status === 'actif').map(s => s.jiraKey).sort();
  assert.deepEqual(keys, ['KAN-1', 'KAN-2', 'KAN-3'], 'backlog compris, terminés anciens écartés');
  assert.equal(st.active.burndown, null);
  assert.ok(!jira.calls.some(x => /\/board\/2\/sprint/.test(x)), 'aucun sprint demandé pour un board Kanban');
  const periods = await api('GET', '/sprints');
  assert.equal(periods[0].state, 'active');
  assert.ok(periods[0].id < 0);

  // Cadence modifiée, puis réglage invalide refusé.
  assert.equal((await api('PUT', '/kanban', { weeks: 1 })).kanban.weeks, 1);
  await assert.rejects(api('PUT', '/kanban', { weeks: 5 }), /Cadence invalide/);

  // Board « simple » sans sprints : reconnu à la première synchronisation.
  const simple = await api('POST', `/clients/${c.id}/teams`, { boardId: 3, boardName: 'Simple', boardType: 'simple' });
  assert.equal(simple.kanban, null);
  await api('POST', '/sync');
  st = await api('GET', '/state');
  assert.ok(st.active.teamInfo.kanban, 'équipe passée en Kanban');
  assert.deepEqual(st.active.subjects.map(s => s.jiraKey), ['SIM-1']);
  assert.equal(st.active.teamInfo.id, simple.id);

  // Retour aux sprints : le board refuse les sprints, l'erreur est expliquée (et l'équipe repasse en Kanban à la synchro suivante en mode auto).
  assert.equal((await api('PUT', '/kanban', { off: true })).kanban, null);
});
