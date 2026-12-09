'use strict';
// Calculs et formatages purs des écrans du front : bilan de sprint, tendances, âge des impediments, découpe PDF.
const test = require('node:test');
const assert = require('node:assert/strict');
const { chargerFront, plat } = require('./helpers/front');

const f = chargerFront(['socle-base.js', 'palette.js', 'suivi.js', 'tendances.js', 'synthese.js', 'bilan.js'])
  .expose('sprintStats', 'subjectJourneys', 'mergeRetroSprints', 'ageLabel', 'trShort', 'trNum', 'trReadable', 'trMeasures', 'pageCuts');

const sujet = (id, extra = {}) => ({ id, weather: 'soleil', done: false, ...extra });

test('âge d’un impediment : aujourd’hui, singulier, pluriel', () => {
  assert.equal(f.ageLabel(0), 'aujourd’hui');
  assert.equal(f.ageLabel(1), '1 jour ouvré');
  assert.equal(f.ageLabel(3), '3 jours ouvrés');
});

test('bilan : indicateurs d’un sprint à partir de ses photos', () => {
  const ps = [
    { date: '2026-12-01', team: { avg: 3 }, subjects: [sujet('A'), sujet('B', { openAlerts: ['retard'] })] },
    { date: '2026-12-02', team: { avg: 2 }, subjects: [sujet('A', { done: true }), sujet('B', { openAlerts: ['retard'] }), sujet('C', { revisionCount: 1, initialTargetDate: '2026-12-05', targetDate: '2026-12-08' })] },
  ];
  const s = f.sprintStats(ps);
  assert.equal(s.photos, 2);
  assert.equal(s.tracked, 3);
  assert.equal(s.done, 1);
  assert.equal(s.added, 1);
  assert.equal(s.revised, 1);
  assert.equal(s.shift, 3);
  assert.equal(s.alerts, 1);
  assert.equal(s.mean, 2.5);
  assert.deepEqual(plat(s.avgs.map(a => a.avg)), [3, 2]);
});

test('bilan : sans photo exploitable, pas de moyenne et rien d’ajouté', () => {
  const s = f.sprintStats([{ date: '2026-12-01', subjects: [sujet('A')] }]);
  assert.equal(s.mean, null);
  assert.equal(s.added, 0);
  assert.equal(f.sprintStats([]).tracked, 0);
});

test('bilan : les sujets du sprint en cours priment pour le décompte', () => {
  const ps = [{ date: '2026-12-01', subjects: [sujet('A')] }];
  const s = f.sprintStats(ps, [sujet('A', { done: true }), sujet('B', { done: true })]);
  assert.equal(s.tracked, 2);
  assert.equal(s.done, 2);
});

test('bilan : parcours météo, les sujets passés par l’orage d’abord', () => {
  const ps = [
    { subjects: [sujet('A', { weather: 'soleil' }), sujet('B', { weather: 'soleil' }), sujet('C', { weather: 'nuage' })] },
    { subjects: [sujet('A', { weather: 'brouillard' }), sujet('B', { weather: 'orage' }), sujet('C', { weather: 'nuage' })] },
    { subjects: [sujet('A', { weather: 'orage' }), sujet('B', { weather: 'orage' }), sujet('C', { weather: 'nuage' })] },
  ];
  const j = f.subjectJourneys(ps);
  assert.deepEqual(plat(j.map(x => x.s.id)), ['A', 'B']);
  assert.deepEqual(plat(j[0].path), ['soleil', 'brouillard', 'orage']);
  assert.equal(j[0].bad, 2);
  assert.ok(!j.some(x => x.s.id === 'C'));
});

test('bilan : un sujet terminé n’ajoute plus de météo à son parcours', () => {
  const ps = [{ subjects: [sujet('A', { weather: 'orage' })] }, { subjects: [sujet('A', { weather: 'soleil', done: true })] }];
  const [j] = f.subjectJourneys(ps);
  assert.equal(j.done, true);
  assert.deepEqual(plat(j.path), ['orage']);
});

test('bilan : fusion des sprints avec photos et sprints Jira, du plus récent au plus ancien', () => {
  const photos = [{ k: '10|S10', id: 10, name: 'S10' }];
  const jira = [{ id: 10, name: 'S10' }, { id: 12, name: 'S12' }, { id: 8, name: 'S8' }];
  const m = f.mergeRetroSprints(photos, jira);
  assert.deepEqual(plat(m.map(s => s.id)), [12, 10, 8]);
  assert.equal(m.find(s => s.id === 10).jira, undefined);
  assert.equal(m.find(s => s.id === 12).k, '12|S12');
});

test('tendances : libellé court et nombre à la française', () => {
  assert.equal(f.trShort('Sprint 12'), 'S12');
  assert.equal(f.trShort('Alpha-release-long'), 'Alpha-re');
  assert.equal(f.trShort(null), '');
  assert.equal(f.trNum(2.345), '2,3');
  assert.equal(f.trNum(3), '3');
});

test('tendances : une courbe exige 3 mesures dont deux consécutives', () => {
  const rows = v => v.map(x => ({ m: x }));
  assert.equal(f.trMeasures(rows([1, null, 2]), 'm'), 2);
  assert.equal(f.trReadable(rows([1, 2]), 'm'), false);
  assert.equal(f.trReadable(rows([1, null, 2, null, 3]), 'm'), false);
  assert.equal(f.trReadable(rows([1, 2, null, 3]), 'm'), true);
});

test('export PDF : coupes de pages sans traverser un bloc déplaçable', () => {
  assert.deepEqual(plat(f.pageCuts(500, 1000, [])), [0, 500]);
  assert.deepEqual(plat(f.pageCuts(2500, 1000, [])), [0, 1000, 2000, 2500]);
  // Le bloc 900-1100 traverse la coupe à 1000 : on coupe juste avant lui.
  assert.deepEqual(plat(f.pageCuts(2500, 1000, [{ top: 900, bottom: 1100 }])), [0, 900, 1900, 2500]);
  // Un bloc qui commence trop haut dans la page (< 40 %) n'est pas déplacé.
  assert.deepEqual(plat(f.pageCuts(1500, 1000, [{ top: 300, bottom: 1100 }])), [0, 1000, 1500]);
});

// ---------- Tableau : filtres, tri, imbrication (tableau-filtres.js) ----------
const tb = chargerFront(['socle-base.js', 'tableau-filtres.js'], { S: { showClosed: false, showOut: false } })
  .expose('S', 'kind', 'isDone', 'statusList', 'nestChildren', 'sortSubjects', 'filterSubjects', 'boardSubjects');
const sj = (id, extra = {}) => ({ id, title: id, status: 'actif', weather: 'soleil', ...extra });

test('tableau : catégorie d’un ticket (us, bug, autre)', () => {
  assert.equal(tb.kind({ jiraType: 'Bug' }), 'bug');
  assert.equal(tb.kind({}), 'autre');
});

test('tableau : terminé dans l’outil ou dans Jira', () => {
  assert.equal(tb.isDone({ status: 'termine' }), true);
  assert.equal(tb.isDone({ jiraDone: true }), true);
  assert.equal(tb.isDone({ status: 'actif' }), false);
});

test('tableau : les sous-tâches se placent sous leur parent', () => {
  const l = [sj('A', { jiraKey: 'X-1' }), sj('B', { jiraKey: 'X-2' }), sj('a1', { jiraKey: 'X-3', jiraParent: 'X-1' })];
  assert.deepEqual(plat(tb.nestChildren(l)).map(s => s.id), ['A', 'a1', 'B']);
});

test('tableau : statuts ordonnés par catégorie puis par nom', () => {
  const l = [sj('1', { jiraStatus: 'Fini', jiraStatusCategory: 'done' }), sj('2', { jiraStatus: 'À faire', jiraStatusCategory: 'new' }), sj('3', { jiraStatus: 'À faire', jiraStatusCategory: 'new' })];
  assert.deepEqual(plat(tb.statusList(l)).map(e => [e.name, e.count]), [['À faire', 2], ['Fini', 1]]);
});

test('tableau : tri par météo (orage d’abord, terminés en fin) et filtre météo', () => {
  const l = [sj('s', { weather: 'soleil' }), sj('o', { weather: 'orage' }), sj('t', { weather: 'orage', status: 'termine' })];
  assert.deepEqual(plat(tb.sortSubjects([...l])).map(s => s.id), ['o', 's', 't']);
  Object.assign(tb.S, { showClosed: true, filter: 'orage', sort: 'meteo' });
  try {
    assert.deepEqual(plat(tb.filterSubjects({ subjects: l })).map(s => s.id), ['o', 't']);
  } finally {
    for (const k of ['filter', 'sort']) delete tb.S[k];
    tb.S.showClosed = false;
  }
});

// ---------- Tableau : suggestions du daily (tableau-suggestions.js) ----------
const sg = chargerFront(['socle-base.js', 'tableau-filtres.js', 'tableau-suggestions.js'],
  { S: { state: { today: '2026-12-09' } }, pref: () => '[]' })
  .expose('stallReason', 'suggestions');

test('suggestions : motif d’alerte d’un ticket signalé ou qui stagne', () => {
  assert.equal(sg.stallReason({}), '');
  assert.equal(sg.stallReason({ jiraFlagged: true, stalledDays: 3, jiraStatus: 'En cours' }),
    'Signalé (drapeau) dans Jira · En « En cours » depuis 3 jour(s) ouvré(s)');
});

test('suggestions : seuls les tickets actifs qui stagnent, sans alerte ouverte', () => {
  const a = { subjects: [
    sj('A', { stalledDays: 2, jiraStatus: 'En cours' }),
    sj('B', { stalledDays: 2, jiraStatus: 'En cours', alerts: [{ id: 1 }] }),
    sj('C', { stalledDays: 2, jiraStatus: 'En cours', status: 'termine' }),
    sj('D')] };
  assert.deepEqual(plat(sg.suggestions(a)).map(s => s.id), ['A']);
});

// ---------- Tableau : epics (tableau-epics.js) ----------
const ep = chargerFront(['socle-base.js', 'tableau-filtres.js', 'tableau-epics.js'], { S: {} })
  .expose('epicOf', 'scopeText', 'delayText', 'paceText');

test('epics : l’epic d’une sous-tâche est celle de sa story', () => {
  const story = { jiraKey: 'X-1', jiraEpic: { key: 'E-1' } };
  const sub = { jiraKey: 'X-2', jiraParent: 'X-1' };
  assert.equal(ep.epicOf(sub, new Map([['X-1', story], ['X-2', sub]])).key, 'E-1');
  assert.equal(ep.epicOf({ jiraKey: 'Y' }, new Map()), null);
});

test('epics : évolution du périmètre et verdict de rythme', () => {
  assert.equal(ep.scopeText(11, 8), '11 ticket(s) (+3 depuis le début du sprint)');
  assert.equal(ep.scopeText(5, 5), '5 ticket(s)');
  assert.equal(ep.paceText({ status: 'ahead' }), 'En avance');
  assert.equal(ep.delayText(null), '');
});
