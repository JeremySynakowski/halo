'use strict';
// Anomalies d'étiquettes (#165) : tickets sans étiquette d'équipe connue, tickets à deux étiquettes, signalement par l'API,
// et tickets d'action créés avec l'étiquette de l'équipe.
const test = require('node:test');
const assert = require('node:assert/strict');
const DoubleJira = require('./helpers/double-jira');
const { startHaloMemoire } = require('./helpers/halo-memoire');

const ticket = (key, labels, extra = {}) => ({ key, type: 'Story', summary: key, status: 'En cours', statusCategory: 'indeterminate', parent: '', flagged: false, labels,
  epic: null, statusSince: '', startedAt: '', transitions: [], done: false, assignee: '', dueDate: '', closedAt: '', points: 3, ...extra });

async function monde(t, issues, extra = {}) {
  const jira = new DoubleJira({ boards: [{ id: 1, name: 'Board commun', type: 'scrum' }],
    sprints: [{ id: 10, name: 'Sprint 10', state: 'active', start: '2026-12-07', end: '2026-12-18', goal: 'But', closedOn: '' }], issues: { 10: issues }, ...extra });
  const halo = await startHaloMemoire(jira);
  t.after(() => halo.stop());
  const c = await halo.api('POST', '/clients', { name: 'C', jiraUrl: 'https://x.atlassian.net', email: 'sam@example.com', token: 'jeton' });
  const equipe = label => halo.api('POST', `/clients/${c.id}/teams`, { boardId: 1, boardName: 'Board commun', ...(label ? { label } : {}), name: label || '' });
  const sync = async id => { await halo.api('POST', `/teams/${id}/activate`); await halo.api('POST', '/sync'); return (await halo.api('GET', '/state')).active; };
  return { jira, halo, c, equipe, sync };
}

test('sans étiquette connue : ignorés mais comptés ; double étiquette : clés listées dans chaque équipe concernée', async t => {
  const { halo, equipe, sync } = await monde(t, [ticket('PAY-1', ['alpha']), ticket('PAY-2', ['beta']), ticket('PAY-3', ['Alpha', 'beta']), ticket('PAY-4', []), ticket('PAY-5', ['autre']),
    ticket('PAY-6', ['alpha'], { type: 'Sous-tâche' })]);
  const a = await equipe('alpha'), b = await equipe('beta');
  const ea = await sync(a.id);
  assert.equal(ea.teamInfo.anomalies.untagged, 2, 'PAY-4 et PAY-5 (la sous-tâche n\'est pas comptée)');
  assert.deepEqual(ea.teamInfo.anomalies.doubles, ['PAY-3']);
  const eb = await sync(b.id);
  assert.deepEqual(eb.teamInfo.anomalies.doubles, ['PAY-3']);
  assert.equal(eb.teamInfo.anomalies.untagged, 2);
  // Exposé par l'API : liste des équipes du client et vue d'ensemble.
  const st = await halo.api('GET', '/state');
  assert.deepEqual(st.client.teams.map(x => x.anomalies.untagged), [2, 2]);
  const ov = await halo.api('GET', '/teams/overview');
  assert.deepEqual(ov.teams.map(x => x.anomalies.doubles), [['PAY-3'], ['PAY-3']]);
});

test('une équipe du client pas encore créée : son ticket est compté « sans étiquette connue » ; créée ensuite, il ne l\'est plus', async t => {
  const { equipe, sync } = await monde(t, [ticket('PAY-1', ['alpha']), ticket('PAY-2', ['beta'])]);
  const a = await equipe('alpha');
  assert.equal((await sync(a.id)).teamInfo.anomalies.untagged, 1);
  await equipe('beta');
  assert.equal((await sync(a.id)).teamInfo.anomalies.untagged, 0, 'recalculé à chaque synchronisation');
  assert.deepEqual((await sync(a.id)).teamInfo.anomalies.doubles, []);
});

test('équipe sans étiquette : aucune anomalie, aucune lecture légère ; échec de la lecture légère : synchro réussie, anomalies conservées', async t => {
  const { jira, equipe, sync } = await monde(t, [ticket('PAY-1', []), ticket('PAY-2', ['alpha'])]);
  const sans = await equipe('');
  const e = await sync(sans.id);
  assert.equal(e.teamInfo.anomalies, null);
  assert.equal(jira.surveys || 0, 0);
  const a = await equipe('alpha');
  assert.equal((await sync(a.id)).teamInfo.anomalies.untagged, 1);
  jira.denySurvey = true;
  jira.data.issues[10].push(ticket('PAY-3', []));
  const apres = await sync(a.id);
  assert.equal(apres.teamInfo.anomalies.untagged, 1, 'dernier résultat conservé');
  assert.equal(apres.subjects.length, 1, 'la synchronisation elle-même a réussi');
});

test('ticket d\'action créé avec l\'étiquette de l\'équipe, et conservé après la synchronisation suivante', async t => {
  const { jira, halo, equipe, sync } = await monde(t, [ticket('PAY-1', ['alpha'])], { project: 'PAY', autoSprint: 10 });
  const a = await equipe('alpha');
  await sync(a.id);
  await halo.api('PUT', '/actionjira', { type: 'Story' });   // type affiché au tableau par défaut
  const act = await halo.api('POST', '/actions', { text: 'Écrire la doc', sprintId: 10, sprintName: 'Sprint 10' });
  const done = await halo.api('POST', `/actions/${act.id}/ticket`);
  assert.deepEqual(jira.created[0].labels, ['halo', 'retro', 'alpha']);
  const apres = await sync(a.id);
  assert.ok(apres.subjects.some(s => s.jiraKey === done.key && s.status !== 'hors_sprint'), 'le ticket d\'action reste dans le sprint de l\'équipe');
  assert.equal(apres.teamInfo.anomalies.untagged, 0);
});

test('équipe sans étiquette : le ticket d\'action garde ses étiquettes habituelles', async t => {
  const { jira, halo, equipe, sync } = await monde(t, [ticket('PAY-1', [])], { project: 'PAY' });
  const a = await equipe('');
  await sync(a.id);
  const act = await halo.api('POST', '/actions', { text: 'Action' });
  await halo.api('POST', `/actions/${act.id}/ticket`);
  assert.deepEqual(jira.created[0].labels, ['halo', 'retro']);
});

test('un résultat d\'un autre sprint ou d\'une autre étiquette n\'est jamais présenté comme actuel', () => {
  const { anomaliesView } = require('../logic/etiquettes');
  const team = { label: 'alpha', sprint: { id: 10 }, anomalies: { untagged: 2, doubles: ['PAY-3'], at: 'x', label: 'alpha', sprintId: 10 } };
  assert.equal(anomaliesView(team).untagged, 2);
  assert.equal(anomaliesView({ ...team, sprint: { id: 11 } }), null);
  assert.equal(anomaliesView({ ...team, label: 'beta' }), null);
  assert.equal(anomaliesView({ ...team, label: '' }), null);
});
