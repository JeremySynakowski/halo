'use strict';
// Lecture Jira filtrée par l'étiquette d'équipe (#164) : tableau, Kanban, vélocité, épics.
// Deux parties : le double en mémoire (règles de Halo) et le faux Jira HTTP (vrai client : JQL réellement envoyé).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const DoubleJira = require('./helpers/double-jira');
const MockJira = require('./helpers/mock-jira');
const { startHaloMemoire } = require('./helpers/halo-memoire');
const { startHalo, client } = require('./helpers/halo-process');
const { toIssue } = require('../jira/transformation');

const ticket = (key, labels, extra = {}) => ({ key, type: 'Story', summary: key, status: 'En cours', statusCategory: 'indeterminate', parent: '', flagged: false, labels,
  epic: null, statusSince: '', startedAt: '', transitions: [], done: false, assignee: '', dueDate: '', closedAt: '', points: 3, ...extra });
const fini = (key, labels, points, extra = {}) => ticket(key, labels, { done: true, status: 'Terminé', statusCategory: 'done', closedAt: '2026-11-30', points, ...extra });

async function monde(t, data) {
  const jira = new DoubleJira({ boards: [{ id: 1, name: 'Board commun', type: 'scrum' }],
    sprints: [{ id: 9, name: 'Sprint 9', state: 'closed', start: '2026-11-23', end: '2026-12-04', goal: '', closedOn: '2026-12-04' },
      { id: 10, name: 'Sprint 10', state: 'active', start: '2026-12-07', end: '2026-12-18', goal: 'But', closedOn: '' }], ...data });
  const halo = await startHaloMemoire(jira);
  t.after(() => halo.stop());
  const c = await halo.api('POST', '/clients', { name: 'C', jiraUrl: 'https://x.atlassian.net', email: 'sam@example.com', token: 'jeton' });
  const equipe = async (label, name) => (await halo.api('POST', `/clients/${c.id}/teams`, { boardId: 1, boardName: 'Board commun', ...(label ? { label } : {}), ...(name ? { name } : {}) }));
  const etat = async id => { await halo.api('POST', `/teams/${id}/activate`); return (await halo.api('GET', '/state')).active; };
  const cles = a => a.subjects.filter(s => s.status !== 'hors_sprint').map(s => s.jiraKey).sort();
  return { jira, halo, c, equipe, etat, cles };
}

test('transformation : les étiquettes du ticket sont lues', () => {
  assert.deepEqual(toIssue({ key: 'A-1', fields: { labels: ['alpha', 'beta'] } }, '', {}).labels, ['alpha', 'beta']);
  assert.deepEqual(toIssue({ key: 'A-2', fields: {} }, '', {}).labels, []);
});

test('deux équipes, même board et même sprint : chacune ne voit que ses tickets ; double étiquette dans les deux ; sans étiquette ignoré', async t => {
  const { jira, halo, equipe, etat, cles } = await monde(t, { issues: { 10: [ticket('PAY-1', ['alpha']), ticket('PAY-2', ['beta']), ticket('PAY-3', ['alpha', 'beta']), ticket('PAY-4', []), ticket('PAY-5', ['autre'])], 9: [] } });
  const a = await equipe('alpha', 'Alpha'), b = await equipe('BETA', 'Bêta');
  await halo.api('POST', `/teams/${a.id}/activate`); await halo.api('POST', '/sync');
  await halo.api('POST', `/teams/${b.id}/activate`); await halo.api('POST', '/sync');
  assert.deepEqual(cles(await etat(a.id)), ['PAY-1', 'PAY-3']);
  assert.deepEqual(cles(await etat(b.id)), ['PAY-2', 'PAY-3']);
  assert.deepEqual((await etat(a.id)).subjects.find(s => s.jiraKey === 'PAY-3').jiraLabels, ['alpha', 'beta']);
  assert.ok(jira.queries.filter(q => q.method === 'sprintIssues').every(q => q.label), 'toute lecture de tickets porte l\'étiquette');
});

test('« Tout synchroniser » avec plusieurs équipes sur un même sprint : chacune garde ses tickets', async t => {
  const { halo, equipe, etat, cles } = await monde(t, { issues: { 10: [ticket('PAY-1', ['alpha']), ticket('PAY-2', ['beta'])], 9: [] } });
  const a = await equipe('alpha'), b = await equipe('beta');
  const r = await halo.api('POST', '/teams/sync-all');
  assert.deepEqual(r.results.map(x => x.ok), [true, true]);
  assert.deepEqual(cles(await etat(a.id)), ['PAY-1']);
  assert.deepEqual(cles(await etat(b.id)), ['PAY-2']);
});

test('un ticket qui change d\'étiquette sort du tableau de l\'ancienne équipe à la synchro suivante', async t => {
  const { jira, halo, equipe, etat, cles } = await monde(t, { issues: { 10: [ticket('PAY-1', ['alpha']), ticket('PAY-2', ['alpha'])], 9: [] } });
  const a = await equipe('alpha'), b = await equipe('beta');
  await halo.api('POST', '/teams/sync-all');
  assert.deepEqual(cles(await etat(a.id)), ['PAY-1', 'PAY-2']);
  jira.data.issues[10][1].labels = ['beta'];
  await halo.api('POST', '/teams/sync-all');
  assert.deepEqual(cles(await etat(a.id)), ['PAY-1']);
  assert.equal((await etat(a.id)).subjects.find(s => s.jiraKey === 'PAY-2').status, 'hors_sprint');
  assert.deepEqual(cles(await etat(b.id)), ['PAY-2']);
});

test('vélocité d\'un sprint terminé : seulement les points des tickets de l\'équipe', async t => {
  const { halo, equipe, etat } = await monde(t, { issues: { 10: [], 9: [fini('PAY-10', ['alpha'], 8), fini('PAY-11', ['beta'], 5), fini('PAY-12', ['alpha'], 2), fini('PAY-13', [], 13), ticket('PAY-14', ['alpha'], { points: 21 })] } });
  const a = await equipe('alpha'), b = await equipe('beta');
  const seul = await equipe('');   // équipe sans étiquette sur le même board : comportement d'avant
  for (const x of [a, b, seul]) { await halo.api('POST', `/teams/${x.id}/activate`); await halo.api('POST', '/sync'); }
  assert.equal((await etat(a.id)).sprintVelocities[9], 10, 'alpha : 8 + 2, ni les 5 de beta ni les 13 sans étiquette');
  assert.equal((await etat(b.id)).sprintVelocities[9], 5);
  assert.equal((await etat(a.id)).velocity.perSprint, 10);
});

test('avancement d\'une epic partagée : filtré par l\'étiquette de l\'équipe', async t => {
  const epic = { key: 'PAY-E', summary: 'Epic partagée' };
  const { halo, equipe, etat } = await monde(t, {
    issues: { 10: [ticket('PAY-1', ['alpha'], { epic }), ticket('PAY-2', ['beta'], { epic })], 9: [] },
    epicIssues: { 'PAY-E': [fini('PAY-1', ['alpha'], 3), ticket('PAY-2', ['beta']), ticket('PAY-6', ['beta']), fini('PAY-7', ['beta'], 3)] },
    epics: { 'PAY-E': { done: 2, total: 4, doneDates: [], pointsLeft: 0, pointsDone: 0, unestimated: 0 } } });
  const a = await equipe('alpha'), b = await equipe('beta');
  for (const x of [a, b]) { await halo.api('POST', `/teams/${x.id}/activate`); await halo.api('POST', '/sync'); }
  const pa = (await etat(a.id)).epicProgress['PAY-E'], pb = (await etat(b.id)).epicProgress['PAY-E'];
  assert.deepEqual([pa.done, pa.total], [1, 1]);
  assert.deepEqual([pb.done, pb.total], [1, 3]);
});

test('équipe sans étiquette : aucune étiquette transmise, tous les tickets, comportement inchangé', async t => {
  const { jira, halo, equipe, etat, cles } = await monde(t, { issues: { 10: [ticket('PAY-1', ['alpha']), ticket('PAY-2', [])], 9: [] }, points: { 9: 13 } });
  const x = await equipe('');
  await halo.api('POST', `/teams/${x.id}/activate`); await halo.api('POST', '/sync');
  assert.deepEqual(cles(await etat(x.id)), ['PAY-1', 'PAY-2']);
  assert.equal((await etat(x.id)).sprintVelocities[9], 13);
  assert.ok(jira.queries.every(q => q.label === ''));
});

test('Jira refuse la recherche par étiquette : message explicite, tableau existant conservé', async t => {
  const { jira, halo, equipe, etat, cles } = await monde(t, { issues: { 10: [ticket('PAY-1', ['alpha'])], 9: [] } });
  const a = await equipe('alpha');
  await halo.api('POST', `/teams/${a.id}/activate`); await halo.api('POST', '/sync');
  jira.denyLabel = true;
  await assert.rejects(halo.api('POST', '/sync'), /refuse la recherche par étiquette « alpha »/);
  assert.deepEqual(cles(await etat(a.id)), ['PAY-1']);
  assert.match((await etat(a.id)).lastSyncError || (await halo.api('GET', '/teams/overview')).teams[0].lastSyncError, /étiquette/);
});

// ---- Vrai client Jira contre le faux Jira HTTP : le JQL réellement envoyé ----

async function monde2(t, setup) {
  const jira = await MockJira.start();
  if (setup) setup(jira);
  const halo = await startHalo();
  t.after(async () => { await halo.stop(); await jira.close(); fs.rmSync(halo.dir, { recursive: true, force: true }); });
  const api = client(halo.url);
  const c = await api('POST', '/clients', { name: 'Client Test', jiraUrl: jira.url, email: 'sam@example.com', token: 'jeton-de-test-1234' });
  const ajout = async (label, extra = {}) => { const e = await api('POST', `/clients/${c.id}/teams`, { boardId: 1, boardName: 'Équipe Test', label, ...extra }); await api('POST', `/teams/${e.id}/activate`); return e; };
  return { jira, api, ajout };
}

test('HTTP : le sprint est lu avec le JQL de l\'étiquette ; vélocité du sprint terminé limitée à l\'étiquette', async t => {
  const { jira, api, ajout } = await monde2(t, j => {
    const fin = j.sprints[0].startDate.slice(0, 10) + 'T10:00:00.000Z';   // résolu pendant le sprint 9
    const autre = j.issue(6, 'PAY-X', 'Story', 'Autre équipe', 'done', 5, '', fin);
    autre.fields.labels = ['autre'];
    j.issues[9][0].fields.resolutiondate = fin; j.issues[9][0].fields.statuscategorychangedate = fin;
    j.issues[9].push(autre);
  });
  await ajout('equipe-test');
  await api('POST', '/sync');
  const st = (await api('GET', '/state')).active;
  assert.deepEqual(st.subjects.map(s => s.jiraKey).sort(), ['PAY-1', 'PAY-2', 'PAY-3', 'PAY-4']);
  assert.ok(jira.jqls.some(q => q === 'labels = "equipe-test" ORDER BY Rank ASC'), jira.jqls.join(' | '));
  assert.equal(st.sprintVelocities[9], 8, 'les 5 points de l\'autre équipe ne comptent pas');
});

test('HTTP : étiquette à guillemet et barre oblique correctement échappée, tickets retrouvés', async t => {
  const label = 'a"b\\c';
  const { jira, api, ajout } = await monde2(t, j => { j.issues[10][0].fields.labels = [label]; });
  await ajout(label);
  await api('POST', '/sync');
  assert.deepEqual((await api('GET', '/state')).active.subjects.map(s => s.jiraKey), ['PAY-1']);
  assert.ok(jira.jqls.includes('labels = "a\\"b\\\\c" ORDER BY Rank ASC'), jira.jqls.join(' | '));
});

test('HTTP : champ Étiquettes restreint (400) : message clair, rien de détourné', async t => {
  const { jira, api, ajout } = await monde2(t);
  await ajout('equipe-test');
  jira.ctl.denyLabelSearch = true;
  await assert.rejects(api('POST', '/sync'), /Jira refuse la recherche par étiquette « equipe-test »/);
});

test('HTTP Kanban : tickets et débit filtrés par l\'étiquette', async t => {
  const { jira, api, ajout } = await monde2(t, j => {
    const a = j.issue(21, 'KAN-1', 'Story', 'Alpha', 'doing', 3, '');
    const b = j.issue(22, 'KAN-2', 'Story', 'Bêta', 'doing', 3, ''); b.fields.labels = ['beta'];
    j.ctl.kanban = { 1: [a, b] };
  });
  await ajout('equipe-test', { boardType: 'kanban' });
  await api('POST', '/sync');
  assert.deepEqual((await api('GET', '/state')).active.subjects.map(s => s.jiraKey), ['KAN-1']);
  assert.ok(jira.jqls.some(q => /^\(statusCategory != Done OR updated >= ".*"\) AND labels = "equipe-test" ORDER BY Rank ASC$/.test(q)), jira.jqls.join(' | '));
  assert.ok(jira.jqls.some(q => /^statusCategory = Done AND updated >= ".*" AND labels = "equipe-test"$/.test(q)), 'débit filtré aussi');
});

test('HTTP : un 400 sans rapport avec les étiquettes garde son message d\'origine', async t => {
  const { jira, api, ajout } = await monde2(t);
  await ajout('equipe-test');
  jira.ctl.failBoard = 1;   // les sprints du board répondent 500 : pas une affaire d'étiquette
  await assert.rejects(api('POST', '/sync'), err => !/étiquette/.test(err.message));
});
