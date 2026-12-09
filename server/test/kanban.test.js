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

test('débit : tickets terminés par semaine, rythme habituel des semaines complètes, projection en fin de période', () => {
  const p = KB.periodAt(CFG, '2026-12-09');   // du lundi 30 nov. au vendredi 11 déc., aujourd'hui mercredi 9 déc.
  assert.equal(KB.throughputFrom(p), '2026-10-05', '8 semaines avant la première semaine de la période');
  const done = [
    ...['2026-10-06', '2026-10-14', '2026-10-15', '2026-10-21', '2026-10-28', '2026-11-04', '2026-11-12', '2026-11-18', '2026-11-26'].map((closedAt, i) => ({ key: 'H-' + i, closedAt })),
    { key: 'P-1', closedAt: '2026-12-01' }, { key: 'P-2', closedAt: '2026-12-02' }, { key: 'P-3', closedAt: '2026-12-08' },
  ];
  const tp = KB.throughput(done, p, '2026-12-09');
  assert.equal(tp.weeks.length, KB.HISTORY + 1);
  assert.deepEqual(tp.weeks.map(w => w.start).slice(-2), ['2026-11-30', '2026-12-07'], 'la dernière barre est la semaine en cours');
  assert.deepEqual(tp.weeks.map(w => w.count), [2, 1, 1, 1, 1, 1, 1, 2, 1], 'semaines du 12 oct. au 7 déc. ; le ticket du 6 oct. sort de la fenêtre');
  assert.deepEqual(tp.weeks.filter(w => w.inPeriod).map(w => w.start), ['2026-11-30', '2026-12-07']);
  assert.equal(tp.weeks[KB.HISTORY].current, true);
  assert.equal(tp.avg, 1.3, 'moyenne des 8 semaines complètes : 10 / 8');
  assert.deepEqual([tp.low, tp.high, tp.sample], [1, 2, 8]);
  assert.equal(tp.periodDone, 3);
  assert.equal(tp.daysLeft, 2, 'jeudi et vendredi');
  assert.equal(tp.expected, 4, '3 + 1,3 / 5 × 2 ≈ 3,5 arrondi');

  // Période passée : la semaine de référence est sa dernière semaine, pas de projection.
  const past = KB.periodAt(CFG, '2026-12-09');
  const closed = KB.throughput(done, { ...past, state: 'closed' }, '2027-01-20');
  assert.equal(closed.weeks[KB.HISTORY].start, '2026-12-07');
  assert.equal(closed.expected, null);
  assert.equal(closed.weeks[KB.HISTORY].current, false);
  assert.equal(KB.throughput(null, p, '2026-12-09'), null);
});

test('débit : commence à la première semaine suivie de l’équipe, sans rythme habituel avant une semaine complète', () => {
  const p = KB.periodAt(CFG, '2026-12-09');
  const done = [{ key: 'A', closedAt: '2026-11-20' }, { key: 'B', closedAt: '2026-11-25' }, { key: 'C', closedAt: '2026-12-08' }];
  const neuve = KB.throughput(done, p, '2026-12-09', '2026-12-07');
  assert.deepEqual(neuve.weeks.map(w => w.start), ['2026-12-07'], 'équipe démarrée le 7 déc. : une seule barre');
  assert.deepEqual([neuve.avg, neuve.low, neuve.high, neuve.sample, neuve.expected], [null, null, null, 0, null]);
  assert.equal(neuve.periodDone, 1, 'seul C tombe dans la période (depuis le 30 nov.)');
  const t = KB.throughput(done, p, '2026-12-09', '2026-11-25');
  assert.deepEqual(t.weeks.map(w => w.start), ['2026-11-23', '2026-11-30', '2026-12-07']);
  assert.deepEqual([t.avg, t.sample], [0.5, 2]);
});

test('débit de l’équipe : seulement pour une période Kanban dont les tickets terminés ont été lus', () => {
  const p = KB.periodAt(CFG, '2026-12-09');
  assert.equal(L.teamThroughput({ sprint: p }, '2026-12-09'), null, 'pas encore synchronisée');
  assert.equal(L.teamThroughput({ sprint: { id: 10, start: '2026-12-01', end: '2026-12-11' }, throughputDone: [] }, '2026-12-09'), null, 'sprint Scrum');
  assert.equal(L.teamThroughput({ sprint: p, throughputDone: [] }, '2026-12-09').avg, 0);
});

test('travail en cours et âge des tickets : équipe Kanban seulement, depuis le passage « en cours »', () => {
  const p = KB.periodAt(CFG, '2026-12-09');
  const tk = (key, cat, since, extra = {}) => ({ id: key, jiraKey: key, title: key, status: 'actif', jiraType: 'Story', jiraStatus: cat === 'indeterminate' ? 'En cours' : 'À faire',
    jiraStatusCategory: cat, jiraStartedAt: since, jiraStatusSince: '2026-12-08', ...extra });
  const t = { sprint: p, subjects: [tk('K-1', 'indeterminate', '2026-11-25'), tk('K-2', 'indeterminate', '2026-12-09', { jiraStatus: 'Revue' }), tk('K-3', 'new', '2026-11-01'),
    tk('K-4', 'indeterminate', '2026-12-01', { jiraDone: true }), tk('K-5', 'indeterminate', '2026-12-01', { jiraType: 'Sous-tâche' }), tk('K-6', 'indeterminate', '', { status: 'hors_sprint' })] };
  const w = L.teamWip(t, '2026-12-09');
  assert.equal(w.count, 2, 'à faire, terminés, types masqués et tickets sortis non comptés');
  assert.deepEqual(w.items.map(x => [x.key, x.age]), [['K-1', 11], ['K-2', 1]], 'du plus ancien au plus récent, en jours ouvrés, jour de début compris');
  assert.deepEqual(w.byStatus, [{ status: 'En cours', count: 1 }, { status: 'Revue', count: 1 }]);
  assert.deepEqual([w.avgAge, w.maxAge], [6, 11]);
  assert.deepEqual(w.limit, { days: 12, from: 'avg' }, 'sans cycle time de référence : double de l’âge moyen');
  assert.equal(w.items.some(x => x.old), false);
  assert.equal(L.ageDays({ ...tk('K-7', 'indeterminate', ''), jiraStatusSince: '2026-12-08' }, '2026-12-09'), 2, 'repli sur l’entrée dans le statut');
  assert.equal(L.teamWip({ ...t, sprint: { id: 10, start: '2026-12-01', end: '2026-12-11' } }, '2026-12-09'), null, 'sprint Scrum');
});

test('début du travail lu dans Jira : premier passage dans un statut « en cours »', () => {
  const { startedAt } = require('../jira/transformation');
  const cats = { 1: 'new', 3: 'indeterminate', 4: 'indeterminate', 5: 'done', 'n:revue': 'indeterminate' };
  const h = (created, to, toString = '') => ({ created, items: [{ field: 'status', to, toString }] });
  const log = { histories: [h('2026-12-03T10:00:00.000+0100', '4'), h('2026-12-01T09:00:00.000+0100', '3'), h('2026-12-04T10:00:00.000+0100', '5')] };
  assert.equal(startedAt(log, cats, { status: { statusCategory: { key: 'done' } } }), '2026-12-01', 'le plus ancien passage, quel que soit l’ordre du changelog');
  assert.equal(startedAt({ histories: [h('2026-12-02T09:00:00.000+0100', '99', 'Revue')] }, cats, {}), '2026-12-02', 'statut reconnu par son nom');
  assert.equal(startedAt({ histories: [] }, cats, { status: { statusCategory: { key: 'indeterminate' } }, statuscategorychangedate: '2026-11-30T09:00:00.000+0100' }), '2026-11-30', 'repli : en cours depuis le changement de catégorie');
  assert.equal(startedAt({ histories: [h('2026-12-02T09:00:00.000+0100', '5')] }, cats, { status: { statusCategory: { key: 'done' } } }), '', 'terminé sans être passé en cours');
});

test('cycle time : tickets terminés de la période, référence des semaines précédentes, seuil de vieillissement', () => {
  const p = KB.periodAt(CFG, '2026-12-09');   // 30 nov. → 11 déc.
  const done = (key, startedAt, closedAt, extra = {}) => ({ id: key, jiraKey: key, title: key, status: 'termine', jiraType: 'Story', jiraDone: true, jiraStartedAt: startedAt, jiraClosedAt: closedAt, ...extra });
  const subjects = [
    done('C-1', '2026-11-30', '2026-12-01'), done('C-2', '2026-12-02', '2026-12-02'), done('C-3', '2026-11-20', '2026-12-04'),
    done('C-4', '', '2026-12-03'), done('C-5', '2026-12-01', '2026-12-03', { jiraType: 'Sous-tâche' }),
    ...[2, 3, 3, 4, 6].map((d, i) => done('R-' + i, '2026-11-02', ['2026-11-03', '2026-11-04', '2026-11-04', '2026-11-05', '2026-11-09'][i])),
    { id: 'W', jiraKey: 'W', title: 'W', status: 'actif', jiraType: 'Story', jiraStatus: 'En cours', jiraStatusCategory: 'indeterminate', jiraStartedAt: '2026-11-26', sprintIds: [] },
  ];
  const t = { sprint: p, kanban: { weeks: 2, start: '2026-10-05' }, subjects };   // équipe suivie depuis octobre
  const c = L.teamCycle(t, '2026-12-09');
  assert.deepEqual(c.period.items.map(x => [x.key, x.days]), [['C-3', 11], ['C-1', 2], ['C-2', 1]], 'sans les tickets jamais passés en cours ni les sous-tâches');
  assert.deepEqual(c.period.stats, { count: 3, avg: 4.7, median: 2, p85: 11, min: 1, max: 11 });
  assert.deepEqual(c.ref, { count: 5, avg: 3.6, median: 3, p85: 6, min: 2, max: 6 }, 'référence : les 8 semaines avant la période');
  const w = L.teamWip(t, '2026-12-09', c);
  assert.deepEqual(w.limit, { days: 6, from: 'p85' });
  assert.deepEqual(w.items.map(x => [x.key, x.age, x.old]), [['W', 10, true]]);
  assert.equal(L.periodCycle({ ...t, kanban: { weeks: 2, start: '2026-11-30' } }, p, '2026-12-09').ref, null, 'pas de référence avant le début du suivi');
  assert.equal(L.teamCycle({ ...t, sprint: { id: 10, start: '2026-12-01', end: '2026-12-11' } }, '2026-12-09'), null, 'sprint Scrum');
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
  assert.equal(st.active.throughput.periodDone, 1, 'débit : KAN-3, terminé cette semaine ; KAN-1 et KAN-2 non terminés');
  assert.equal(st.active.throughput.weeks.length, 1, 'équipe suivie depuis cette semaine : une seule barre de débit');
  assert.equal(st.active.throughput.avg, null, 'pas encore de rythme habituel');
  assert.deepEqual(st.active.wip.items.map(x => x.key), ['KAN-1'], 'travail en cours : KAN-1');
  assert.equal(st.active.subjects.find(s => s.jiraKey === 'KAN-1').ageDays, 1);
  assert.ok(jira.calls.some(x => /^jql:statusCategory = Done AND updated >= /.test(x)), 'tickets terminés lus pour le débit');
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
