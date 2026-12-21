'use strict';
// Vélocité d'un sprint terminé : jamais figée sur le calcul d'un sprint encore en cours, jamais un 0 trompeur quand les points sont inconnus.
const test = require('node:test');
const assert = require('node:assert/strict');
const DoubleJira = require('./helpers/double-jira');
const { startHaloMemoire } = require('./helpers/halo-memoire');

const SP9 = { id: 9, name: 'Sprint 9', state: 'active', start: '2026-11-23', end: '2026-12-04', goal: '', closedOn: '' };
const SP10 = { id: 10, name: 'Sprint 10', state: 'active', start: '2026-12-07', end: '2026-12-18', goal: '', closedOn: '' };
const story = key => ({ key, type: 'Story', summary: key, status: 'En cours', statusCategory: 'indeterminate', parent: '', flagged: false, labels: [], epic: null,
  statusSince: '', startedAt: '', transitions: [], done: false, assignee: '', dueDate: '', closedAt: '', points: 3 });

async function monde(t) {
  const jira = new DoubleJira({ boards: [{ id: 1, name: 'Board', type: 'scrum' }], sprints: [{ ...SP9 }], issues: { 9: [story('PAY-1')], 10: [story('PAY-2')] }, points: { 9: 0 } });
  const halo = await startHaloMemoire(jira);
  t.after(() => halo.stop());
  const c = await halo.api('POST', '/clients', { name: 'C', jiraUrl: 'https://x.atlassian.net', email: 'sam@example.com', token: 'jeton' });
  const team = await halo.api('POST', `/clients/${c.id}/teams`, { boardId: 1, boardName: 'Board' });
  await halo.api('POST', `/teams/${team.id}/activate`);
  const velos = async () => (await halo.api('GET', '/state')).active.sprintVelocities;
  const clore = () => { jira.data.sprints = [{ ...SP9, state: 'closed', closedOn: '2026-12-04' }, { ...SP10 }]; };
  return { jira, halo, velos, clore };
}

test('un sprint synchronisé en cours (0 point) est recalculé une fois clos, puis la valeur définitive est gardée', async t => {
  const { jira, halo, velos, clore } = await monde(t);
  await halo.api('POST', '/sync');
  assert.equal((await velos())[9], 0, 'sprint en cours, rien de terminé pour l\'instant');
  clore(); jira.data.points[9] = 13;
  await halo.api('POST', '/sync');
  assert.equal((await velos())[9], 13, 'recalculée après la clôture : le 0 du début de sprint n\'est pas figé');
  jira.data.points[9] = 99;
  await halo.api('POST', '/sync');
  assert.equal((await velos())[9], 13, 'calculée après la clôture : définitive, reprise du cache');
});

test('points inconnus : vélocité non mesurée (pas 0), puis recalculée quand ils reviennent', async t => {
  const { jira, halo, velos, clore } = await monde(t);
  await halo.api('POST', '/sync');
  clore(); jira.data.points[9] = null;
  await halo.api('POST', '/sync');
  assert.equal((await velos())[9], undefined, 'points inconnus : non mesurée, pas « 0 pts »');
  jira.data.points[9] = 21;
  await halo.api('POST', '/sync');
  assert.equal((await velos())[9], 21);
});

test('JiraClient.sprintDonePoints : somme des points terminés, null si inconnus ou non estimés', async () => {
  const { JiraClient } = require('../jira');
  const done = (points, extra = {}) => ({ fields: { status: { statusCategory: { key: 'done' } }, issuetype: { subtask: false }, resolutiondate: '2026-12-01T10:00:00.000+0100', cf1: points, ...extra } });
  const client = (issues, fields = [{ id: 'cf1', name: 'Story Points', custom: true }]) => {
    const c = new JiraClient('https://x.atlassian.net', 'sam@example.com', 'jeton');
    c.get = async path => path.includes('/rest/api/2/field') ? fields : { issues, total: issues.length };
    return c;
  };
  assert.equal(await client([done(5), done(3), done(null)]).sprintDonePoints(9, null, '2026-12-04'), 8, 'les tickets terminés sans estimation ne comptent pas, les autres oui');
  assert.equal(await client([done(null), done(null)]).sprintDonePoints(9, null, '2026-12-04'), null, 'tickets terminés sans aucun point : non mesurée');
  assert.equal(await client([done(5)], []).sprintDonePoints(9, null, '2026-12-04'), null, 'champ de points illisible : non mesurée');
  assert.equal(await client([]).sprintDonePoints(9, null, '2026-12-04'), 0, 'aucun ticket terminé : 0 légitime');
});
