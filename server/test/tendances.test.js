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
  assert.deepEqual(T.trends({}), { sprints: [], changes: { weather: null, donePct: null, velocity: null, badPct: null, roti: null } });
});
