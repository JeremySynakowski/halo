'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../logic');

test('types affichés par défaut : user stories et bugs', () => {
  const cases = { Story: true, 'User Story': true, Récit: true, Bug: true, Bogue: true, Anomalie: true,
    Tâche: false, 'Sous-tâche': false, Epic: false, Task: false };
  for (const [name, want] of Object.entries(cases)) assert.equal(L.isDefaultType(name), want, name);
});

test('sélection de types personnalisée, insensible à la casse ; sujets manuels toujours affichés', () => {
  const t = { issueTypes: ['Tâche'] };
  assert.equal(L.shownType({ jiraKey: 'A-1', jiraType: 'Bug' }, t), false);
  assert.equal(L.shownType({ jiraKey: 'A-2', jiraType: 'tâche' }, t), true);
  assert.equal(L.shownType({ title: 'manuel' }, t), true);
});

test('météo moyenne : absents et non renseignés exclus, arrondi à une décimale', () => {
  const t = {
    members: [{ id: 'a', active: true }, { id: 'b', active: true }, { id: 'c', active: true }, { id: 'd', active: true }, { id: 'e', active: false }],
    daily: { personal: { a: { weather: 'soleil' }, b: { weather: 'orage' }, c: { weather: 'nuage' } }, absent: { d: true } },
  };
  const st = L.teamStats(t);
  assert.equal(st.present, 3);
  assert.equal(st.responses, 3);
  assert.equal(st.avg, 2.7); // (4 + 1 + 3) / 3
});

test("changement de jour : l'objectif du jour passe en « précédent » et les météos sont remises à zéro", () => {
  const t = { subjects: [{ dailyObjective: 'finir X' }], daily: { date: '2000-01-01', personal: { a: { weather: 'soleil' } } } };
  assert.equal(L.rollover(t), true);
  assert.equal(t.subjects[0].prevDailyObjective, 'finir X');
  assert.equal(t.subjects[0].dailyObjective, '');
  assert.deepEqual(t.daily.personal, {});
  assert.equal(L.rollover(t), false);
});

test('synchronisation : création, passage hors sprint et assignés inconnus', () => {
  const t = { subjects: [], members: [{ name: 'Alice' }] };
  const sprint = { id: 7, name: 'S7', end: '2030-01-10' };
  const missing = L.applySync(t, 'https://x.atlassian.net/', sprint, [
    { key: 'A-1', type: 'Story', summary: 'Un', status: 'En cours', assignee: 'Alice', dueDate: '' },
    { key: 'A-2', type: 'Bug', summary: 'Deux', status: 'À faire', assignee: 'Bruno', dueDate: '2030-01-05' },
    { key: 'A-3', type: 'Sous-tâche', summary: 'Trois', status: 'Test', statusCategory: 'indeterminate', parent: 'A-1', assignee: 'Alice' },
    { key: 'A-4', type: 'Story', summary: 'Quatre', status: 'À faire', parent: 'E-1', epic: { key: 'E-1', summary: 'Paiement' } },
  ]);
  assert.deepEqual(t.subjects[3].jiraEpic, { key: 'E-1', summary: 'Paiement', url: 'https://x.atlassian.net/browse/E-1' });
  assert.equal(t.subjects[0].jiraEpic, null);
  assert.deepEqual(missing, ['Bruno']);
  assert.equal(t.subjects[2].jiraParent, 'A-1');
  assert.equal(t.subjects[2].jiraStatusCategory, 'indeterminate');
  assert.equal(t.subjects.length, 4);
  assert.equal(t.subjects[0].targetDate, '2030-01-10');
  assert.equal(t.subjects[0].jiraUrl, 'https://x.atlassian.net/browse/A-1');
  assert.deepEqual(t.subjects.map(s => s.rank), [0, 1, 2, 3]); // ordre de priorité Jira
  L.applySync(t, 'https://x.atlassian.net', sprint, [{ key: 'A-1', type: 'Story', summary: 'Un', status: 'Fini', assignee: 'Alice' }]);
  assert.equal(t.subjects[1].status, 'hors_sprint');
});

test('photo du jour : tri par gravité et changements depuis la photo précédente', () => {
  const now = new Date(2030, 0, 8, 10); // mardi
  const t = {
    boardName: 'Alpha', sprint: { id: 1, name: 'S1', end: '2030-01-10' }, members: [], daily: { personal: {}, absent: {} },
    subjects: [
      { id: 's1', jiraKey: 'A-1', jiraType: 'Story', title: 'Un', weather: 'soleil', status: 'actif', sprintIds: [1], alerts: [] },
      { id: 's2', jiraKey: 'A-2', jiraType: 'Bug', title: 'Deux', weather: 'orage', status: 'actif', sprintIds: [1], alerts: [] },
      { id: 's3', jiraKey: 'A-3', jiraType: 'Tâche', title: 'Trois', weather: 'orage', status: 'actif', sprintIds: [1], alerts: [] },
    ],
    photos: [{ id: 'p0', date: '2030-01-07', takenAt: new Date(2030, 0, 7, 10).toISOString(), team: { avg: 3 },
      subjects: [{ id: 's1', weather: 'soleil', targetDate: '' }, { id: 's2', weather: 'nuage', targetDate: '' }] }],
  };
  const p = L.buildPhoto({ name: 'ACME' }, t, now, '');
  assert.deepEqual(p.subjects.map(s => s.jiraKey), ['A-2', 'A-1']); // la tâche n'est pas un type affiché
  assert.equal(p.daysLeft, 2); // mercredi et jeudi
  assert.equal(p.changes.prevDate, '2030-01-07');
  assert.deepEqual(p.changes.degraded, ['A-2 Deux : nuage → orage']);
});

test('photo du jour : sujets terminés (outil ou Jira) inclus, marqués, en dernier et jamais « en retard »', () => {
  const now = new Date(2030, 0, 8, 10);
  const t = {
    sprint: { id: 1, end: '2030-01-10' }, members: [], daily: {}, photos: [],
    subjects: [
      { id: 'a', jiraKey: 'A-1', jiraType: 'Story', title: 'Fini outil', weather: 'orage', status: 'termine', sprintIds: [1], targetDate: '2030-01-01' },
      { id: 'b', jiraKey: 'A-2', jiraType: 'Story', title: 'Fini Jira', weather: 'soleil', status: 'actif', jiraDone: true, jiraClosedAt: '2030-01-06', sprintIds: [1] },
      { id: 'c', jiraKey: 'A-3', jiraType: 'Bug', title: 'En cours', weather: 'soleil', status: 'actif', sprintIds: [1], targetDate: '2030-01-01' },
      { id: 'd', jiraKey: 'A-4', jiraType: 'Story', title: 'Archivé', weather: 'soleil', status: 'archive', sprintIds: [1] },
    ],
  };
  const p = L.buildPhoto({ name: 'X' }, t, now, '');
  assert.deepEqual(p.subjects.map(s => [s.jiraKey, s.done, s.overdue]), [['A-3', false, true], ['A-1', true, false], ['A-2', true, false]]);
  assert.equal(p.subjects.find(s => s.jiraKey === 'A-2').closedAt, '2030-01-06'); // date de clôture Jira
  assert.equal(p.subjects.find(s => s.jiraKey === 'A-3').closedAt, '');
});

test("objectifs : évolution de la météo par rapport à la photo précédente", () => {
  const now = new Date(2030, 0, 8, 10);
  const t = {
    sprint: null, members: [], daily: { date: '2030-01-08' }, subjects: [],
    objectives: [
      { id: 'o1', title: 'Livrer le paiement', weather: 'soleil', dueDate: '2030-01-20',
        comments: [{ date: '2030-01-07', text: 'hier' }, { date: '2030-01-08', text: 'Recette validée ce matin' }] },
      { id: 'o2', title: 'Stabiliser la recette', weather: 'orage', dueDate: '2030-01-15' },
      { id: 'o3', title: 'Former l\'équipe', weather: 'nuage', dueDate: '2030-01-31', achievedAt: '2030-01-08' },
      { id: 'o4', title: 'Nouvel objectif', weather: 'brouillard', dueDate: '2030-02-01' },
      { id: 'o5', title: 'Créé ce matin en nuage, passé en soleil', weather: 'soleil', initialWeather: 'nuage', dueDate: '2030-02-01' },
      { id: 'o6', title: 'Créé avant la version, passé en orage', weather: 'orage', dueDate: '2030-02-01', history: [{ field: 'météo', from: 'soleil', to: 'orage' }] },
    ],
    photos: [{ id: 'p0', date: '2030-01-07', takenAt: new Date(2030, 0, 7).toISOString(), subjects: [], team: {},
      objectives: [{ id: 'o1', weather: 'nuage' }, { id: 'o2', weather: 'nuage' }, { id: 'o3', weather: 'nuage' }] }],
  };
  const p = L.buildPhoto({ name: 'X' }, t, now, '');
  // o5 et o6 ne figurent pas dans la photo précédente : référence = météo à la création.
  assert.deepEqual(p.objectives.map(o => [o.id, o.evolution]), [['o1', 'up'], ['o2', 'down'], ['o3', 'same'], ['o4', 'same'], ['o5', 'up'], ['o6', 'down']]);
  assert.equal(p.objectives[0].dueDate, '2030-01-20');
  assert.equal(p.objectives[0].comment, 'Recette validée ce matin'); // commentaire du jour seulement
  assert.equal(p.objectives[1].comment, '');
  assert.deepEqual(p.objectives.map(o => o.achieved), [false, false, true, false, false, false]);
  assert.equal(p.objectives[2].achievedAt, '2030-01-08');
  // Dernier changement de la journée : Nuage → Orage puis Orage → Brouillard = amélioration, même si Brouillard < Nuage.
  const zig = { id: 'z', title: 'Zigzag', weather: 'brouillard', initialWeather: 'nuage', dueDate: '2030-02-01', createdAt: '2030-01-08T08:00:00Z',
    history: [{ field: 'météo', from: 'nuage', to: 'orage', at: '2030-01-08T09:00:00Z' }, { field: 'météo', from: 'orage', to: 'brouillard', at: '2030-01-08T10:00:00Z' }] };
  assert.deepEqual(L.objectiveEvolution(zig, null), { ref: 'orage', evolution: 'up', source: 'change' });
  // Changements antérieurs à la photo de référence : ignorés, comparaison à la photo.
  const prevPhoto = { takenAt: '2030-01-08T11:00:00Z', objectives: [{ id: 'z', weather: 'brouillard' }] };
  assert.deepEqual(L.objectiveEvolution(zig, prevPhoto), { ref: 'brouillard', evolution: 'same', source: 'photo' });
  // Première photo : référence = météo à la création.
  assert.deepEqual(L.buildPhoto({ name: 'X' }, { ...t, photos: [] }, now, '').objectives.map(o => o.evolution), ['same', 'same', 'same', 'same', 'up', 'down']);
});

test("import d'objectifs depuis un PDF : création, mise à jour par libellé, commentaires locaux conservés", () => {
  const OBJ = require('../objectifs');
  const t = { objectives: [{ id: 'bbbbbbbbbbbbbbb9', title: 'stabiliser la recette', weather: 'nuage', dueDate: '2030-01-18',
    history: [], comments: [{ date: '2030-01-08', text: 'local' }] }] };
  const incoming = [
    { id: 'aaaaaaaaaaaaaaa1', title: 'Livrer', weather: 'soleil', dueDate: '2030-01-23', comments: [{ date: '2030-01-08', text: 'ok' }] },
    { id: 'aaaaaaaaaaaaaaa2', title: 'Stabiliser la recette', weather: 'orage', dueDate: '2030-01-20', comments: [{ date: '2030-01-08', text: 'distant' }] },
    { title: '', weather: 'soleil', dueDate: '2030-01-01' },
  ];
  const plan = OBJ.planObjectives(t, incoming);
  assert.deepEqual(plan.items.map(i => i.action), ['nouveau', 'mise à jour']);
  assert.equal(plan.invalid, 1);
  assert.equal(OBJ.applyObjectives(t, plan), 2);
  const s = t.objectives.find(o => o.id === 'bbbbbbbbbbbbbbb9');
  assert.equal(s.weather, 'orage');
  assert.deepEqual(s.comments.map(c => c.text), ['local']); // le commentaire local du même jour est conservé
  assert.equal(t.objectives.find(o => o.title === 'Livrer').id, 'aaaaaaaaaaaaaaa1');
  assert.deepEqual(OBJ.planObjectives(t, incoming).items.map(i => i.action), ['identique', 'identique']);
});

test('stagnation : jours ouvrés dans un statut « en cours », hors terminés et à faire', () => {
  assert.equal(L.workdaysSince('2026-10-16', '2026-10-19'), 1); // vendredi → lundi
  assert.equal(L.workdaysSince('2026-10-12', '2026-10-19'), 5);
  assert.equal(L.workdaysSince('2026-10-19', '2026-10-19'), 0);
  const s = { jiraKey: 'A-1', status: 'actif', jiraStatusCategory: 'indeterminate', jiraStatusSince: '2026-10-13' };
  assert.equal(L.stalledDays(s, '2026-10-19', 3), 4);
  assert.equal(L.stalledDays(s, '2026-10-19', 5), 0); // sous le seuil
  assert.equal(L.stalledDays(s, '2026-10-19', 0), 0); // détection désactivée
  assert.equal(L.stalledDays({ ...s, jiraStatusCategory: 'new' }, '2026-10-19', 3), 0);
  assert.equal(L.stalledDays({ ...s, jiraDone: true }, '2026-10-19', 3), 0);
});

test('photo du jour : les sous-tâches sont exclues, même affichées au tableau', () => {
  const sub = (id, type) => ({ id, jiraKey: id, jiraType: type, title: id, status: 'actif', weather: 'soleil', sprintIds: [1], alerts: [], revisions: [] });
  const t = { sprint: { id: 1, name: 'S1', end: '2030-01-10' }, members: [], daily: {}, photos: [],
    subjects: [sub('A-1', 'Story'), sub('A-2', 'Subtask'), sub('A-3', 'Sous-tâche')], issueTypes: ['Story', 'Subtask', 'Sous-tâche'] };
  const p = L.buildPhoto({ name: 'C' }, t, new Date('2030-01-07T10:00:00'), '');
  assert.deepEqual(p.subjects.map(s => s.jiraKey), ['A-1']);
});

test("objectif de sprint Jira : une ligne par objectif, suivi des modifications dans Jira", () => {
  assert.deepEqual(L.goalLines('- Livrer le paiement\n2) Stabiliser le panier\n\n• livrer le paiement'), ['Livrer le paiement', 'Stabiliser le panier']);
  const t = { subjects: [], members: [], objectives: [{ id: 'm', title: 'Objectif manuel', weather: 'nuage', initialWeather: 'nuage', dueDate: '2030-01-01', history: [], comments: [] }] };
  const sprint = { id: 7, name: 'S7', state: 'active', end: '2030-01-10', goal: 'A\nB' };
  L.applySync(t, 'https://x', sprint, []);
  assert.deepEqual(t.objectives.map(o => o.title), ['Objectif manuel', 'A', 'B']);
  assert.equal(t.objectives[1].dueDate, '2030-01-10');
  t.objectives[2].weather = 'orage'; // B modifié dans l'outil
  L.applySync(t, 'https://x', { ...sprint, goal: 'C', end: '2030-01-14' }, []);
  assert.deepEqual(t.objectives.map(o => [o.title, !!o.jiraGoalRemoved, o.dueDate]),
    [['Objectif manuel', false, '2030-01-01'], ['B', true, '2030-01-14'], ['C', false, '2030-01-14']]); // A non touché : supprimé
  L.applySync(t, 'https://x', { ...sprint, id: 8, goal: '' }, []); // nouveau sprint : objectifs importés du précédent retirés
  assert.deepEqual(t.objectives.map(o => o.title), ['Objectif manuel']);
  L.applySync(t, 'https://x', { ...sprint, id: 8, state: 'closed', goal: 'D' }, []); // sprint consulté non actif : rien d'importé
  assert.deepEqual(t.objectives.map(o => o.title), ['Objectif manuel']);
});

test('mouvements Jira : statut quitté → statut actuel depuis le dernier daily, et rubrique « Ce qui a changé »', () => {
  const tr = [{ at: '2030-01-03T10:00:00Z', from: 'À faire', to: 'En cours' }, { at: '2030-01-07T09:00:00Z', from: 'En cours', to: 'Test' }, { at: '2030-01-07T11:00:00Z', from: 'Test', to: 'En revue' }];
  assert.deepEqual(L.moveSince({ jiraTransitions: tr }, '2030-01-06T08:00:00Z'), { from: 'En cours', to: 'En revue', count: 2, at: '2030-01-07T11:00:00Z' });
  assert.equal(L.moveSince({ jiraTransitions: tr }, '2030-01-08T00:00:00Z'), null);
  assert.equal(L.moveSince({ jiraTransitions: [tr[1], { at: '2030-01-07T10:00:00Z', from: 'Test', to: 'En cours' }] }, '2030-01-06T00:00:00Z'), null); // aller-retour
  const sub = (id, extra = {}) => ({ id, jiraKey: id, jiraType: 'Story', title: id, status: 'actif', weather: 'soleil', sprintIds: [1], alerts: [], revisions: [], createdAt: '2030-01-01T00:00:00Z', ...extra });
  const t = { sprint: { id: 1, name: 'S1', end: '2030-01-10' }, members: [], daily: {}, issueTypes: [],
    photos: [{ id: 'p0', date: '2030-01-04', takenAt: '2030-01-04T10:00:00Z', subjects: [{ id: 'A-1', weather: 'soleil', done: false }, { id: 'A-2', weather: 'soleil', done: false }] }],
    subjects: [sub('A-1', { jiraTransitions: tr }), sub('A-2', { jiraDone: true }), sub('A-3', { createdAt: '2030-01-06T09:00:00Z' })] };
  const p = L.buildPhoto({ name: 'C' }, t, new Date('2030-01-07T12:00:00Z'), '');
  assert.deepEqual(p.changes.moved, ['A-1 A-1 : En cours → En revue']);
  assert.deepEqual(p.changes.closed, ['A-2 A-2']);
  assert.deepEqual(p.changes.added, ['A-3 A-3']);
});

test("sous-tâches : terminées dès que leur ticket parent l'est, même ouvertes dans Jira", () => {
  const parent = { jiraKey: 'A-1', jiraType: 'Story', status: 'actif', jiraDone: true };
  const sub = { jiraKey: 'A-2', jiraType: 'Sous-tâche', jiraParent: 'A-1', status: 'actif', jiraDone: false, jiraStatusCategory: 'indeterminate', jiraStatusSince: '2030-01-01' };
  const byKey = new Map([['A-1', parent], ['A-2', sub]]);
  assert.equal(L.doneByParent(sub, byKey), true);
  assert.equal(L.stalledDays({ ...sub, doneByParent: true }, '2030-01-10', 3), 0); // plus signalée comme stagnante
  assert.equal(L.doneByParent(sub, new Map([['A-1', { ...parent, jiraDone: false }]])), false);
  assert.equal(L.doneByParent(sub, new Map([['A-1', { ...parent, jiraDone: false, status: 'termine' }]])), true); // terminé dans l'outil
  assert.equal(L.doneByParent({ ...sub, jiraType: 'Story' }, byKey), false); // seulement les sous-tâches
  assert.equal(L.doneByParent(sub, new Map()), false); // parent inconnu
});

test("prévision de fin d'epic : rythme réel en jours ouvrés, sprint en cours compris", () => {
  const sprint = { start: '2030-02-11', end: '2030-02-22' }; // lundi → vendredi suivant
  // Exemple : 5 US, 1 close au bout d'un jour → 1 par jour, 4 restantes → fin 4 jours ouvrés plus tard.
  assert.deepEqual(L.epicForecast({ done: 1, total: 5, doneDates: ['2030-02-12'] }, [], sprint, '2030-02-12'),
    { rate: 1, remaining: 4, daysLeft: 4, endDate: '2030-02-18', since: '2030-02-11' });
  // Epic commencée au sprint précédent : la période part du début de ce sprint (10 jours ouvrés le 25/02).
  const closed = [{ start: '2030-01-28', end: '2030-02-08' }, { start: '2030-01-14', end: '2030-01-25' }];
  const f = L.epicForecast({ done: 4, total: 8, doneDates: ['2030-02-01', '2030-02-06', '2030-02-12', '2030-02-15'] }, closed, sprint, '2030-02-15');
  assert.deepEqual([f.since, f.rate, f.daysLeft, f.endDate], ['2030-01-28', 0.3, 14, '2030-03-07']);
  assert.equal(L.epicForecast({ done: 2, total: 6, doneDates: [] }, closed, sprint, '2030-02-15').daysLeft, null); // aucun ticket clos récemment
  assert.equal(L.epicForecast({ done: 5, total: 5, doneDates: [] }, [], sprint, '2030-02-15').daysLeft, 0); // terminée
});

test("rythme d'epic à la Prism : temps écoulé contre travail terminé, ±20 points", () => {
  // 10 jours ouvrés du lundi 11 au vendredi 22 ; le lundi 18/02, 5 journées terminées (celle du jour exclue) = 50 % du temps.
  const at = (done, today) => L.epicPace({ done: 1, total: 4, pointsDone: done, pointsLeft: 10 - done }, '2030-02-11', '2030-02-22', today);
  assert.equal(at(2, '2030-02-18').status, 'late'); // 20 % < 30 %
  assert.deepEqual(at(2, '2030-02-18'), { status: 'late', pctTime: 50, pctDone: 20, unit: 'points', base: 10, done: 2, lost: 6 }); // 10 − 2/0,5
  assert.equal(at(4, '2030-02-18').status, 'ontrack'); // 40 % pour 50 %
  assert.equal(at(8, '2030-02-18').status, 'ahead'); // 80 % > 70 %
  assert.equal(at(0, '2030-02-12'), null); // 1 journée sur 10 : 10 %
  assert.equal(at(0, '2030-02-11'), null); // moins de 20 % du temps écoulé : pas de verdict
  assert.equal(L.epicPace({ done: 1, total: 4 }, '2030-02-11', '', '2030-02-15'), null); // pas d'échéance
  assert.equal(L.epicPace({ done: 1, total: 4 }, '2030-02-11', '2030-02-22', '2030-02-18').unit, 'tickets'); // sans points : tickets
});

test("retard d'epic : échéance passée, ou rythme en retard", () => {
  const p = { done: 2, total: 6 };
  const late = { status: 'late', pctTime: 50, pctDone: 20, unit: 'points', lost: 6 };
  assert.deepEqual(L.epicDelay(p, late, '2030-02-15', '2030-02-11'), { late: true, dueDate: '2030-02-15', pctTime: 50, pctDone: 20, unit: 'points', lost: 6 });
  assert.equal(L.epicDelay(p, { status: 'ontrack' }, '2030-02-15', '2030-02-11'), null); // dans le rythme
  assert.deepEqual(L.epicDelay(p, null, '2030-02-08', '2030-02-11'), { overdue: true, dueDate: '2030-02-08' });
  assert.equal(L.epicDelay({ done: 6, total: 6 }, late, '2030-02-08', '2030-02-11'), null); // terminée
  assert.equal(L.epicDelay(p, late, '', '2030-02-11'), null); // pas d'échéance
  // Rythme correct mais fin estimée après l'échéance : retard en jours ouvrés
  assert.deepEqual(L.epicDelay(p, { status: 'ontrack' }, '2030-02-15', '2030-02-11', { endDate: '2030-02-21' }), { late: true, dueDate: '2030-02-15', days: 4, endDate: '2030-02-21' });
  assert.equal(L.epicDelay(p, { status: 'ontrack' }, '2030-02-15', '2030-02-11', { endDate: '2030-02-14' }), null);
});

test("prévision de fin d'epic à la vélocité : points restants / points par jour ouvré", () => {
  const v = L.teamVelocity([{ start: '2030-01-28', end: '2030-02-08', points: 20 }, { start: '2030-01-14', end: '2030-01-25', points: 10 }, { name: 'MET Sprint 0', start: '2030-01-01', end: '2030-01-10', points: 0 }]);
  assert.deepEqual([v.perDay, v.perSprint, v.sprints], [1.5, 15, 2]); // 30 points sur 20 jours ouvrés ; le « Sprint 0 » est écarté
  // Un autre sprint terminé à 0 point compte dans la vélocité
  const z0 = L.teamVelocity([{ name: 'S2', start: '2030-01-28', end: '2030-02-08', points: 20 }, { name: 'S1', start: '2030-01-14', end: '2030-01-25', points: 0 }]);
  assert.deepEqual([z0.perSprint, z0.sprints, z0.perDay], [10, 2, 1]);
  assert.equal(L.isSprintZero('MET Sprint 0'), true);
  assert.equal(L.isSprintZero('MET Sprint 10'), false);
  assert.equal(L.teamVelocity([{ name: 'SCRUM Sprint 0', start: '2030-01-01', end: '2030-01-10', points: 5 }]), null);
  const f = L.epicForecast({ done: 1, total: 4, pointsLeft: 9, unestimated: 1, doneDates: [] }, [], { start: '2030-02-11', end: '2030-02-22' }, '2030-02-12', v);
  assert.deepEqual([f.mode, f.daysLeft, f.endDate, f.unestimated], ['velocity', 6, '2030-02-20', 1]);
  // Sans vélocité ou sans points restants : repli sur le rythme en tickets.
  assert.equal(L.epicForecast({ done: 1, total: 4, pointsLeft: 0, doneDates: ['2030-02-12'] }, [], { start: '2030-02-11', end: '2030-02-22' }, '2030-02-12', v).mode, undefined);
});

test("fourchette de vélocité : en retard seulement si la date optimiste dépasse l'échéance, sinon à risque ou dans les temps", () => {
  const v = L.teamVelocity([{ start: '2030-01-28', end: '2030-02-08', points: 20 }, { start: '2030-01-14', end: '2030-01-25', points: 10 }]);
  assert.deepEqual([v.perDayHigh, v.perDayLow, v.perSprintHigh, v.perSprintLow], [2, 1, 20, 10]);
  // Un sprint atypique (1 point) n'étire pas la fourchette : bornée à la moitié et au double de la moyenne
  const o = L.teamVelocity([{ start: '2030-01-28', end: '2030-02-08', points: 40 }, { start: '2030-01-14', end: '2030-01-25', points: 40 }, { start: '2030-01-01', end: '2030-01-11', points: 1 }]);
  assert.deepEqual([o.perSprint, o.perSprintLow, o.perSprintHigh], [27, 13.5, 40]);
  // Sprints de durées inégales (10 jours et 3 jours) : la fourchette ne dépend que des points, pas de la durée de chaque sprint
  const u = L.teamVelocity([{ start: '2030-01-28', end: '2030-02-08', points: 60 }, { start: '2030-01-14', end: '2030-01-16', points: 54 }]);
  assert.deepEqual([u.perSprintLow, u.perSprintHigh], [54, 60]);
  assert.equal(Math.round(100 * u.perDayHigh / u.perDayLow), 111);
  const p = { done: 1, total: 4, pointsLeft: 9, unestimated: 0, doneDates: [] };
  const f = L.epicForecast(p, [], { start: '2030-02-11', end: '2030-02-22' }, '2030-02-12', v);
  assert.deepEqual([f.endDate, f.optEndDate, f.pesEndDate], ['2030-02-20', '2030-02-19', '2030-02-25']);
  // Verdict d'après la fin estimée MOYENNE (20/02) : ≥ 2 j ouvrés après l'échéance « late », 1 j « risk », pile « ontrack », avant « ahead »
  const ok = { status: 'ontrack' };
  assert.deepEqual(L.epicDelay(p, ok, '2030-02-15', '2030-02-12', f), { late: true, dueDate: '2030-02-15', days: 3, endDate: '2030-02-20' });
  assert.equal(L.epicDelay(p, ok, '2030-02-18', '2030-02-12', f).days, 2); // 2 jours : en retard
  assert.equal(L.epicDelay(p, ok, '2030-02-19', '2030-02-12', f), null); // 1 jour : à risque, pas en retard
  const r = L.epicRisk(p, '2030-02-19', '2030-02-12', f);
  assert.deepEqual([r.risk, r.endDate, r.days], [true, '2030-02-20', 1]);
  assert.equal(L.epicRisk(p, '2030-02-18', '2030-02-12', f), null);
  assert.equal(L.epicRisk(p, '2030-02-20', '2030-02-12', f), null);
  assert.equal(L.epicOnTime(p, '2030-02-20', '2030-02-12', f).status, 'ontrack'); // pile à l'échéance
  assert.equal(L.epicOnTime(p, '2030-02-21', '2030-02-12', f).status, 'ahead'); // 1 jour avant
  assert.equal(L.epicOnTime(p, '2030-02-19', '2030-02-12', f), null);
  assert.equal(L.epicOnTime({ done: 4, total: 4 }, '2030-02-21', '2030-02-12', f), null); // terminée
  // Le rythme en retard ne compte plus quand une fin estimée existe ; il sert de repli sans prévision
  const late = { status: 'late', pctTime: 50, pctDone: 20, unit: 'points', lost: 6 };
  assert.equal(L.epicDelay(p, late, '2030-02-21', '2030-02-12', f), null);
  assert.equal(L.epicDelay(p, late, '2030-02-21', '2030-02-12', null).late, true);
  // Pas de vélocité basse : pas de date pessimiste, pas de division par zéro
  const z = { perDay: 1, perDayHigh: 2, perDayLow: 0, perSprint: 10, perSprintHigh: 20, perSprintLow: 0, sprints: 2 };
  const fz = L.epicForecast(p, [], { start: '2030-02-11', end: '2030-02-22' }, '2030-02-12', z);
  assert.equal(fz.pesEndDate, '');
});

test('burndown : points restants par jour ouvré face à la droite idéale, sous-tâches et tickets sortis écartés', () => {
  const sprint = { start: '2026-11-02', end: '2026-11-06' }; // lundi → vendredi
  const subs = [
    { jiraKey: 'A-1', jiraType: 'Story', jiraPoints: 5, jiraDone: true, jiraClosedAt: '2026-11-03', status: 'actif' },
    { jiraKey: 'A-2', jiraType: 'Story', jiraPoints: 3, jiraDone: false, status: 'actif' },
    { jiraKey: 'A-3', jiraType: 'Sous-tâche', jiraPoints: 8, status: 'actif' },
    { jiraKey: 'A-4', jiraType: 'Bug', jiraPoints: 2, status: 'hors_sprint' },
    { jiraKey: 'A-5', jiraType: 'Bug', jiraPoints: null, status: 'actif' },
  ];
  const b = L.burndown(subs, sprint, '2026-11-04');
  assert.equal(b.total, 8);
  assert.equal(b.remaining, 3);
  assert.equal(b.unestimated, 1);
  assert.deepEqual(b.days.map(d => d.remaining), [8, 3, 3, null, null]);
  assert.deepEqual(b.days.map(d => d.ideal), [8, 6, 4, 2, 0]);
  assert.equal(L.burndown([], sprint, '2026-11-04'), null);
  assert.equal(L.burndown(subs, { start: '', end: '' }, '2026-11-04'), null);
});

test('photo du jour : les impediments ouverts sont figés, les plus anciens en tête, les levés exclus', () => {
  const t = { sprint: { id: 1, name: 'S1', end: '2030-01-10' }, members: [], daily: {}, photos: [], subjects: [],
    impediments: [
      { id: 'i2', text: 'Récent', owner: 'Ana', key: '', openedAt: '2030-01-08', resolvedAt: '' },
      { id: 'i1', text: 'Ancien', owner: '', key: 'PAY-1', openedAt: '2030-01-02', resolvedAt: '' },
      { id: 'i3', text: 'Levé', openedAt: '2030-01-02', resolvedAt: '2030-01-04' }] };
  const p = L.buildPhoto({ name: 'X' }, t, new Date(2030, 0, 9, 10), '');
  assert.deepEqual(p.impediments.map(x => x.id), ['i1', 'i2']);
  assert.equal(p.impediments[0].ageDays, 5);
});
