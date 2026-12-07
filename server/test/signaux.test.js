'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../signaux');

const TODAY = '2026-12-09';   // mercredi
const subj = (id, o = {}) => ({ id, jiraKey: 'PAY-' + id, jiraType: 'Story', title: 'Sujet ' + id, status: 'actif', weather: 'soleil', dailyObjective: '', ...o });
const photo = (date, subjects = [], personal = {}, o = {}) => ({ id: 'p' + date, date, subjects, personal, replaced: false, ...o });
const ps = (id, weather, dailyObjective = '') => ({ id, weather, dailyObjective });
const team = (o = {}) => ({ subjects: [], members: [], photos: [], daily: { personal: {}, absent: {} }, objectives: [], sprint: null, ...o });

test('seuils : valeurs par défaut, validation et enregistrement par équipe', () => {
  const t = team();
  assert.deepEqual(S.seuils(t), { meteoJours: 3, membreJours: 3, objectifJours: 3, deriveSeuil: 25 });
  S.setSeuils(t, { meteoJours: 5, deriveSeuil: 0 });
  assert.deepEqual(S.seuils(t), { meteoJours: 5, membreJours: 3, objectifJours: 3, deriveSeuil: 0 });
  assert.throws(() => S.setSeuils(t, { meteoJours: -1 }), S.InvalidInput);
  assert.throws(() => S.setSeuils(t, { deriveSeuil: 101 }), S.InvalidInput);
  assert.throws(() => S.setSeuils(t, { membreJours: 1.5 }), S.InvalidInput);
  t.seuils = { meteoJours: 'x' };   // valeur abîmée : repli sur le défaut
  assert.equal(S.seuils(t).meteoJours, 3);
});

test('météo dégradée qui dure : N photos de suite, la saisie du jour compte', () => {
  const t = team({ subjects: [subj('a', { weather: 'orage' }), subj('b', { weather: 'brouillard' }), subj('c', { weather: 'soleil' })],
    photos: [photo('2026-12-07', [ps('a', 'brouillard'), ps('b', 'brouillard'), ps('c', 'orage')]), photo('2026-12-08', [ps('a', 'orage'), ps('b', 'soleil'), ps('c', 'orage')])] });
  const r = S.compute(t, TODAY).meteo;
  assert.deepEqual(r.map(x => [x.id, x.days]), [['a', 3]]);   // b a eu du soleil ; c est au soleil aujourd'hui
});

test('météo dégradée : un sujet terminé, hors sprint ou absent d\'une photo est écarté ; seuil 0 désactive', () => {
  const t = team({ subjects: [subj('a', { weather: 'orage', status: 'termine' }), subj('b', { weather: 'orage' })],
    photos: [photo('2026-12-07', [ps('a', 'orage')]), photo('2026-12-08', [ps('a', 'orage'), ps('b', 'orage')])] });
  assert.deepEqual(S.compute(t, TODAY).meteo, []);   // b n'était pas dans la première photo : série de 2 seulement
  t.seuils = { meteoJours: 2 };
  assert.deepEqual(S.compute(t, TODAY).meteo.map(x => x.id), ['b']);
  t.seuils = { meteoJours: 0 };
  assert.deepEqual(S.compute(t, TODAY).meteo, []);
});

test('météo : une photo du jour remplace la saisie en cours ; une photo remplacée est ignorée', () => {
  const t = team({ subjects: [subj('a', { weather: 'soleil' })], photos: [photo('2026-12-07', [ps('a', 'orage')]), photo('2026-12-08', [ps('a', 'orage')]),
    photo(TODAY, [ps('a', 'orage')]), photo(TODAY, [ps('a', 'soleil')], {}, { id: 'x', replaced: true })] });
  assert.equal(S.compute(t, TODAY).meteo[0].days, 3);
});

test('membre en orage répété : actifs seulement, un absent casse la série, réservé aux noms des photos', () => {
  const members = [{ id: 'm1', name: 'Alice', active: true }, { id: 'm2', name: 'Bruno', active: true }, { id: 'm3', name: 'Chloé', active: false }];
  const t = team({ members, photos: [photo('2026-12-07', [], { Alice: 'orage', Bruno: 'orage', Chloé: 'orage' }), photo('2026-12-08', [], { Alice: 'orage', Bruno: 'nuage', Chloé: 'orage' })],
    daily: { personal: { m1: { weather: 'orage' }, m2: { weather: 'orage' } }, absent: {} } });
  assert.deepEqual(S.compute(t, TODAY).membre.map(x => [x.label, x.days]), [['Alice', 3]]);
  t.daily.absent = { m1: true };
  assert.deepEqual(S.compute(t, TODAY).membre, []);
});

test('objectif du jour repris à l\'identique N fois ; différence de casse ignorée ; sujet terminé écarté', () => {
  const t = team({ subjects: [subj('a', { dailyObjective: 'Finir le test' }), subj('b', { dailyObjective: 'Autre', status: 'termine' })],
    photos: [photo('2026-12-07', [ps('a', 'soleil', 'finir le test'), ps('b', 'soleil', 'Autre')]), photo('2026-12-08', [ps('a', 'soleil', 'Finir le test'), ps('b', 'soleil', 'Autre')])] });
  const r = S.compute(t, TODAY).objectifJour;
  assert.deepEqual(r.map(x => [x.id, x.days]), [['a', 3]]);
  t.subjects[0].dailyObjective = 'Nouvel objectif';
  assert.deepEqual(S.compute(t, TODAY).objectifJour, []);
});

test('objectifs de l\'équipe échus : ni atteints ni manqués', () => {
  const t = team({ objectives: [{ id: 'o1', title: 'Livrer', dueDate: '2026-12-08' }, { id: 'o2', title: 'Fait', dueDate: '2026-12-01', achievedAt: '2026-12-02' },
    { id: 'o3', title: 'Raté', dueDate: '2026-12-01', missedAt: '2026-12-02' }, { id: 'o4', title: 'Futur', dueDate: '2026-12-20' }, { id: 'o5', title: 'Sans date' }] });
  assert.deepEqual(S.compute(t, TODAY).objectifsEchus.map(x => x.id), ['o1']);
  t.seuils = { objectifJours: 0 };
  assert.deepEqual(S.compute(t, TODAY).objectifsEchus, []);
});

test('dérive du sprint : reste à faire au-dessus de l\'idéal, pas avant le 3ᵉ jour ouvré', () => {
  const sprint = { id: 1, name: 'S1', start: '2026-12-07', end: '2026-12-18' };   // 10 jours ouvrés
  const mk = done => team({ sprint, subjects: [
    { id: 'a', jiraKey: 'PAY-1', jiraType: 'Story', status: 'actif', sprintIds: [1], jiraPoints: 10, jiraDone: done, jiraClosedAt: done ? '2026-12-09' : '' },
    { id: 'b', jiraKey: 'PAY-2', jiraType: 'Story', status: 'actif', sprintIds: [1], jiraPoints: 10 }] });
  // mercredi (3ᵉ jour) : idéal = 20 × (1 − 2/9) ≈ 15,6 ; reste 20 → écart ≈ 22 %
  assert.equal(S.compute(mk(false), TODAY).derive, null);   // sous 25 %
  const low = mk(false); low.seuils = { deriveSeuil: 10 };
  const r = S.compute(low, TODAY).derive;
  assert.equal(r.remaining, 20);
  assert.ok(r.pct >= 10 && r.pct < 25, 'pct ' + r.pct);
  assert.equal(S.compute(low, '2026-12-08').derive, null);   // 2ᵉ jour : trop tôt
  assert.equal(S.compute(mk(true), TODAY).derive, null);   // un ticket de 10 points terminé : en avance
  assert.equal(S.compute(low, '2026-12-21').derive, null);   // sprint terminé
});

test('équipe vide ou sans photo : aucun signal, aucune erreur', () => {
  assert.deepEqual(S.compute({}, TODAY), { meteo: [], membre: [], objectifJour: [], objectifsEchus: [], derive: null });
});

test('daily d\'un autre jour (équipe non affichée) : la saisie ne compte pas comme celle du jour', () => {
  const t = team({ subjects: [subj('a', { weather: 'orage' })], photos: [photo('2026-12-07', [ps('a', 'orage')]), photo('2026-12-08', [ps('a', 'orage')])],
    daily: { date: '2026-12-08', personal: {}, absent: {} } });
  assert.deepEqual(S.compute(t, TODAY).meteo, []);
  t.daily.date = TODAY;
  assert.equal(S.compute(t, TODAY).meteo[0].days, 3);
});
