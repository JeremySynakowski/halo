'use strict';
// Accès Jira : transformation pure des réponses, messages du transport (faux Jira local) et synchronisation par le double.
const test = require('node:test');
const assert = require('node:assert/strict');
const { JiraClient, JiraError } = require('../jira');
const { toIssue, toSprint, startedAt } = require('../jira/transformation');
const MockJira = require('./helpers/mock-jira');
const DoubleJira = require('./helpers/double-jira');
const { startHaloMemoire } = require('./helpers/halo-memoire');

test('transformation : un ticket REST devient un ticket Halo, sans réseau', () => {
  const rest = { key: 'PAY-7', fields: { summary: 'Reçu', issuetype: { name: 'Story' }, status: { name: 'En cours', statusCategory: { key: 'indeterminate' } },
    assignee: { displayName: 'Alice' }, customfield_10016: 5, statuscategorychangedate: '2026-12-02T09:00:00.000Z', parent: { key: 'PAY-1', fields: { summary: 'Epic', issuetype: { name: 'Epic', hierarchyLevel: 1 } } } },
  changelog: { histories: [{ created: '2026-12-01T08:00:00.000Z', items: [{ field: 'status', fromString: 'À faire', toString: 'En cours', to: '3' }] }] } };
  const i = toIssue(rest, 'customfield_10016', { 3: 'indeterminate' });
  assert.equal(i.points, 5); assert.equal(i.assignee, 'Alice'); assert.equal(i.done, false);
  assert.deepEqual(i.epic, { key: 'PAY-1', summary: 'Epic' });
  assert.equal(i.startedAt, '2026-12-01'); assert.equal(i.statusSince, '2026-12-02');
  assert.equal(i.transitions.length, 1);
  assert.deepEqual(toSprint({ id: 4, name: 'S4', state: 'active', startDate: '2026-12-07T08:00:00Z', endDate: '2026-12-18T17:00:00Z' }),
    { id: 4, name: 'S4', state: 'active', start: '2026-12-07', end: '2026-12-18', goal: '', closedOn: '' });
  assert.equal(startedAt(null, {}, { status: { statusCategory: { key: 'done' } } }), '');
});

test('transport : le refus 403 à la création donne un message lisible (faux Jira local)', async t => {
  const jira = await MockJira.start();
  t.after(() => jira.close());
  const c = new JiraClient(jira.url, 'sam@example.com', 'jeton');
  assert.equal(await c.myself(), 'Sam Scrum');
  jira.ctl.denyCreate = true;
  await assert.rejects(c.createIssue({ project: 'PAY', type: 'Task', summary: 'x' }), e => e instanceof JiraError && e.status === 403 && /droit « Créer des tickets »/.test(e.message));
});

test('synchronisation par le double : sprint, vélocité et avancement des epics, sans réseau', async t => {
  const story = (key, done, epic) => ({ key, type: 'Story', summary: key, status: done ? 'Terminé' : 'En cours', statusCategory: done ? 'done' : 'indeterminate', parent: '', flagged: false,
    epic: epic ? { key: epic, summary: 'Epic' } : null, statusSince: '', startedAt: '', transitions: [], done, assignee: '', dueDate: '', closedAt: done ? '2026-12-08' : '', points: 3 });
  const jira = new DoubleJira({ boards: [{ id: 1, name: 'Équipe Test', type: 'scrum' }],
    sprints: [{ id: 9, name: 'Sprint 9', state: 'closed', start: '2026-11-23', end: '2026-12-04', goal: '', closedOn: '2026-12-04' },
      { id: 10, name: 'Sprint 10', state: 'active', start: '2026-12-07', end: '2026-12-18', goal: 'But', closedOn: '' }],
    issues: { 10: [story('PAY-1', true, 'PAY-E'), story('PAY-2', false, 'PAY-E')], 9: [] }, points: { 9: 13 },
    epics: { 'PAY-E': { done: 1, total: 2, doneDates: ['2026-12-08'], pointsLeft: 3, pointsDone: 3, unestimated: 0 } }, dueDates: { 'PAY-E': '2027-03-01' } });
  const halo = await startHaloMemoire(jira);
  t.after(() => halo.stop());
  const c = await halo.api('POST', '/clients', { name: 'C', jiraUrl: 'https://x.atlassian.net', email: 'sam@example.com', token: 'jeton' });
  assert.deepEqual(jira.credentials, { url: 'https://x.atlassian.net', email: 'sam@example.com', token: 'jeton' });
  const [b] = await halo.api('GET', `/clients/${c.id}/boards`);
  await halo.api('POST', `/clients/${c.id}/teams`, { boardId: b.id, boardName: b.name });
  await halo.api('POST', '/sync');
  const { active } = await halo.api('GET', '/state');
  assert.deepEqual(active.subjects.map(s => s.jiraKey).sort(), ['PAY-1', 'PAY-2']);
  assert.equal(active.sprintVelocities[9], 13);
  assert.equal(active.epicProgress['PAY-E'].total, 2);
  assert.equal(active.epicProgress['PAY-E'].dueDate, '2027-03-01');
});

test('transformation : la date de création du ticket alimente le lead time', () => {
  const i = toIssue({ key: 'PAY-8', fields: { created: '2026-11-02T09:15:00.000+0100', status: { name: 'À faire', statusCategory: { key: 'new' } } } }, '', {});
  assert.equal(i.createdAt, '2026-11-02');
  assert.equal(toIssue({ key: 'PAY-9', fields: {} }, '', {}).createdAt, '');
});
