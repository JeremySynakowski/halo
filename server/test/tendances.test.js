'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../tendances');

const subj = (id, weather, done = false, jiraType = 'Story') => ({ id, weather, done, jiraType });
const photo = (date, sprintId, subjects, avg, extra = {}) => ({ id: date, date, sprintId, sprintName: `Sprint ${sprintId}`, subjects, team: { avg }, ...extra });

const team = () => ({
  photos: [
    photo('2026-10-12', 8, [subj('a', 'soleil'), subj('b', 'orage')], 3),
    photo('2026-10-13', 8, [subj('a', 'soleil', true), subj('b', 'brouillard'), subj('c', 'nuage')], 2, { impediments: [{ ageDays: 2 }, { ageDays: 4 }] }),
    photo('2026-10-14', 8, [subj('a', 'soleil', true)], 99, { replaced: true }),
    photo('2026-10-26', 9, [subj('d', 'soleil', true), subj('e', 'soleil', true), subj('f', 'soleil', false, 'Sous-tâche')], 4),
    photo('2026-11-09', 10, [subj('g', 'nuage')], null),
  ],
  sprintVelocities: { 8: 13, 9: 21 },
  retroSessions: [
    { sprintId: 8, roti: { r1: { Alice: 4, Bruno: 2 } } },
    { sprintId: 8, roti: { r1: { '1': 0, '2': 0, '3': 1, '4': 0, '5': 1 } } },   // ancien format : comptage par note
    { sprintId: 9, roti: {} },
  ],
});

test('une ligne par sprint, du plus ancien au plus récent, photos remplacées ignorées', () => {
  const r = T.sprintTrends(team());
  assert.deepEqual(r.map(x => x.name), ['Sprint 8', 'Sprint 9', 'Sprint 10']);
  assert.equal(r[0].photos, 2);
  assert.equal(r[0].weather, 2.5);
});

test('sujets : terminés sur suivis (dernier état), sous-tâches exclues', () => {
  const [s8, s9] = T.sprintTrends(team());
  assert.deepEqual([s8.tracked, s8.done, s8.donePct], [3, 1, 33]);
  assert.deepEqual([s9.tracked, s9.done, s9.donePct], [2, 2, 100]);
});

test('part de sujets en brouillard ou en orage, sur les sujets non terminés', () => {
  const [s8] = T.sprintTrends(team());
  // photo 1 : a soleil, b orage ; photo 2 : b brouillard, c nuage (a est terminé) → 2 sur 4
  assert.equal(s8.badPct, 50);
});

test('impediments : ceux de la dernière photo, âge moyen', () => {
  const [s8, s9] = T.sprintTrends(team());
  assert.deepEqual([s8.impediments, s8.impedimentsAge], [2, 3]);
  assert.deepEqual([s9.impediments, s9.impedimentsAge], [0, null]);
});

test('ROTI : moyenne des notes, nouveau format et ancien comptage mélangés ; sans vote, null', () => {
  const [s8, s9] = T.sprintTrends(team());
  assert.equal(s8.rotiVotes, 4);
  assert.equal(s8.roti, 3.5);       // (4 + 2 + 3 + 5) / 4
  assert.equal(s9.roti, null);
});

test('vélocité absente : null, et météo sans réponse : null', () => {
  const s10 = T.sprintTrends(team()).at(-1);
  assert.equal(s10.velocity, null);
  assert.equal(s10.weather, null);
});

test('limite : seuls les sprints les plus récents sont gardés', () => {
  assert.deepEqual(T.sprintTrends(team(), 2).map(x => x.id), [9, 10]);
});

test('évolution : entre les deux derniers sprints qui ont la mesure', () => {
  const { changes } = T.trends(team());
  assert.deepEqual(changes.velocity, { value: 21, previous: 13, delta: 8 });
  assert.deepEqual(changes.weather, { value: 4, previous: 2.5, delta: 1.5 });
  assert.equal(T.lastChange([{ x: 1 }], 'x'), null);
});

test('équipe sans photo', () => {
  assert.deepEqual(T.trends({}), { sprints: [], changes: { weather: null, donePct: null, velocity: null, badPct: null, roti: null, cycle: null, lead: null, actionsPct: null },
    flow: { cycleMissing: true, leadMissing: true } });
});

// ---- Indicateurs de flux : cycle time, lead time, actions de rétro (#103) ----
const fin = (id, created, started, closed, extra = {}) => ({ id, weather: 'soleil', done: !!closed, jiraType: 'Story', closedAt: closed || '', createdAt: created, startedAt: started, ...extra });

test('flux : médianes de cycle time et de lead time par sprint, en jours ouvrés, tickets terminés seulement', () => {
  const t = { photos: [photo('2026-11-13', 9, [
    fin('a', '2026-11-02', '2026-11-04', '2026-11-06'),          // cycle 3 j, lead 5 j
    fin('b', '2026-11-02', '2026-11-05', '2026-11-13'),          // cycle 7 j, lead 10 j
    fin('c', '2026-11-03', '2026-11-05', '2026-11-05'),          // cycle 1 j, lead 3 j
    fin('d', '2026-11-03', '2026-11-06', ''),                    // non terminé : ignoré
    fin('e', '2026-11-03', '2026-11-06', '2026-11-12', { jiraType: 'Sous-tâche' }),   // sous-tâche : ignorée
  ], 3)] };
  const [r] = T.sprintTrends(t);
  assert.equal(r.cycle, 3); assert.equal(r.cycleCount, 3);
  assert.equal(r.lead, 5); assert.equal(r.leadCount, 3);
});

test('flux : dates manquantes ou incohérentes, repli sur le sujet suivi, médiane paire', () => {
  const t = {
    photos: [photo('2026-11-13', 9, [fin('a', '', '', '2026-11-06'), fin('b', '2026-11-09', '2026-11-10', '2026-11-06'), fin('c', '', '', '2026-11-06')], 3)],
    subjects: [{ id: 'c', jiraCreatedAt: '2026-11-02', jiraStartedAt: '2026-11-05' }],   // photo ancienne : dates reprises du sujet
  };
  const [r] = T.sprintTrends(t);
  assert.equal(r.cycleCount, 1); assert.equal(r.cycle, 2);   // seul c : 5 → 6 nov.
  assert.equal(r.leadCount, 1); assert.equal(r.lead, 5);
  const pair = T.sprintTrends({ photos: [photo('2026-11-13', 9, [fin('a', '2026-11-02', '2026-11-02', '2026-11-03'), fin('b', '2026-11-02', '2026-11-02', '2026-11-05')], 3)] })[0];
  assert.equal(pair.cycle, 3);   // 2 j et 4 j : médiane paire = moyenne des deux du milieu
  const none = T.trends({ photos: [photo('2026-11-13', 9, [fin('a', '', '', '2026-11-06')], 3)] });
  assert.equal(none.sprints[0].cycle, null); assert.equal(none.flow.cycleMissing, true); assert.equal(none.flow.leadMissing, true);
});

test('flux : sprint partiel (aucun ticket terminé) sans mesure, sans erreur', () => {
  const r = T.trends({ photos: [photo('2026-11-13', 9, [fin('a', '2026-11-02', '2026-11-03', '')], 3)] });
  assert.equal(r.sprints[0].cycle, null); assert.equal(r.sprints[0].lead, null); assert.equal(r.changes.cycle, null);
});

test('actions de rétro : part des actions faites par sprint, abandonnées écartées, évolution à côté du ROTI', () => {
  const t = { photos: [photo('2026-10-13', 8, [subj('a', 'soleil')], 3), photo('2026-10-27', 9, [subj('b', 'soleil')], 3), photo('2026-11-09', 10, [subj('c', 'soleil')], 3)],
    actions: [{ sprintId: 8, status: 'done' }, { sprintId: 8, status: 'open' }, { sprintId: 8, status: 'dropped' },
      { sprintId: 9, status: 'done' }, { sprintId: 9, status: 'done' }, { sprintId: 9, status: 'open' }, { sprintId: 99, status: 'done' }],
    retroSessions: [{ sprintId: 8, roti: { r1: { A: 2 } } }, { sprintId: 9, roti: { r1: { A: 4 } } }] };
  const { sprints, changes } = T.trends(t);
  assert.deepEqual(sprints.map(r => [r.actions, r.actionsDone, r.actionsPct]), [[2, 1, 50], [3, 2, 67], [0, 0, null]]);
  assert.deepEqual(changes.actionsPct, { value: 67, previous: 50, delta: 17 });
  assert.equal(changes.roti.delta, 2);
});

test('indicateurs d\'équipe : aucune ligne par personne dans la réponse', () => {
  const r = T.trends({ photos: [photo('2026-11-13', 9, [fin('a', '2026-11-02', '2026-11-04', '2026-11-06', { owner: 'Alice' })], 3)] });
  assert.ok(!JSON.stringify(r).includes('Alice'));
});

test('flux : un ticket terminé n\'est mesuré que dans le premier sprint où il apparaît terminé', () => {
  const a = fin('a', '2026-11-02', '2026-11-03', '2026-11-06');
  const t = { photos: [photo('2026-11-13', 9, [a], 3), photo('2026-11-27', 10, [a, fin('b', '2026-11-16', '2026-11-17', '2026-11-20')], 3)] };
  const [s9, s10] = T.sprintTrends(t);
  assert.equal(s9.cycleCount, 1); assert.equal(s10.cycleCount, 1);
});
