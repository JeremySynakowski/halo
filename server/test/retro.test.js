'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../retro');

const steps = () => [
  { kind: 'text', title: 'Bienvenue', minutes: 3 },
  { kind: 'postits', title: 'Collecte', minutes: 10, vote: true, columns: [{ label: 'Start' }, { label: 'Stop' }] },
  { kind: 'actions', title: 'Décider', minutes: 5 },
];

test('formats prédéfinis : tous valides, avec une collecte et une étape de décision', () => {
  const all = R.builtinView();
  assert.ok(all.length >= 5);
  for (const b of all) {
    assert.ok(b.steps.some(s => s.kind === 'postits' || s.kind === 'board'), b.name);
    assert.ok(b.steps.some(s => s.kind === 'actions'), b.name);
    assert.ok(b.steps.every(s => /^[0-9a-f]{16}$/.test(s.id)), b.name);
  }
  assert.ok(R.findTemplate([], 'builtin-ssc'));
  assert.equal(R.findTemplate([], 'nope'), null);
});

test('étapes : titre, type, durée et colonnes contrôlés', () => {
  assert.throws(() => R.cleanSteps([]), /au moins une étape/);
  assert.throws(() => R.cleanSteps([{ kind: 'oups', title: 'x' }]), /type inconnu/);
  assert.throws(() => R.cleanSteps([{ kind: 'text', title: ' ' }]), /titre/);
  assert.throws(() => R.cleanSteps([{ kind: 'text', title: 'x', minutes: 999 }]), /durée/);
  assert.throws(() => R.cleanSteps([{ kind: 'data', title: 'x', slide: 'zzz' }]), /diapo/);
  assert.throws(() => R.cleanSteps([{ kind: 'postits', title: 'x', columns: [] }]), /colonnes/);
  assert.throws(() => R.cleanSteps([{ kind: 'postits', title: 'x', columns: [{ label: '' }] }]), /titre/);
  const s = R.cleanSteps(steps());
  assert.equal(s[1].votes, 3);
  assert.ok(s[1].columns.every(c => c.id));
  assert.equal(new Set(s.map(x => x.id)).size, 3);
});

test('identifiants d\'étape en double : le second est renouvelé', () => {
  const s = R.cleanSteps([{ id: 'a', kind: 'text', title: '1' }, { id: 'a', kind: 'text', title: '2' }]);
  assert.notEqual(s[0].id, s[1].id);
});

test('déroulé : nom obligatoire ; la copie ne partage ni étapes ni colonnes avec la source', () => {
  assert.throws(() => R.createTemplate({ name: ' ', steps: steps() }), /nom/);
  const src = steps();
  const t = R.createTemplate({ name: ' Mon format ', steps: src });
  assert.equal(t.name, 'Mon format');
  const s = R.createSession({ sprintId: '42', sprintName: 'Sprint 42' }, t);
  assert.equal(s.sprintId, 42);
  assert.equal(s.templateName, 'Mon format');
  assert.equal(s.name, 'Rétro Sprint 42');
  assert.notEqual(s.steps[1].id, t.steps[1].id);
  assert.notEqual(s.steps[1].columns[0].id, t.steps[1].columns[0].id);
  R.updateTemplate(t, { name: 'Autre' });
  assert.equal(s.templateName, 'Mon format', 'la séance garde le déroulé tel qu\'il était');
});

function session() {
  return R.createSession({ sprintId: 1, sprintName: 'S1' }, { name: 'x', steps: steps() });
}

test('post-its : texte obligatoire, étape de collecte et colonne connues', () => {
  const s = session(), st = s.steps[1];
  assert.throws(() => R.addNote(s, { stepId: st.id, text: ' ' }), /vide/);
  assert.throws(() => R.addNote(s, { stepId: s.steps[0].id, text: 'x' }), /ne collecte pas/);
  assert.throws(() => R.addNote(s, { stepId: st.id, col: 'zz', text: 'x' }), /Colonne/);
  const n = R.addNote(s, { stepId: st.id, text: ' Trop de réunions ', author: 'Léa' });
  assert.equal(n.col, st.columns[0].id, 'première colonne par défaut');
  assert.equal(n.text, 'Trop de réunions');
  assert.equal(s.notes.length, 1);
});

test('post-its : votes jamais sous zéro, déplacement, lien vers une action, suppression', () => {
  const s = session(), st = s.steps[1];
  const n = R.addNote(s, { stepId: st.id, text: 'a' });
  assert.throws(() => R.updateNote(s, n.id, { vote: -1 }), /pas voté/);
  assert.equal(n.votes, 0);
  R.updateNote(s, n.id, { vote: 1 }); R.updateNote(s, n.id, { vote: 1 });
  assert.equal(n.votes, 2);
  R.updateNote(s, n.id, { col: st.columns[1].id, actionId: 'abc' });
  assert.equal(n.col, st.columns[1].id);
  assert.equal(n.actionId, 'abc');
  assert.throws(() => R.updateNote(s, n.id, { col: 'zz' }), /Colonne/);
  assert.equal(R.updateNote(s, 'inconnu', { vote: 1 }), null);
  assert.equal(R.removeNote(s, n.id), true);
  assert.equal(R.removeNote(s, n.id), false);
});

test('séance : retirer une étape supprime ses post-its, retirer une colonne les replace dans la première', () => {
  const s = session(), st = s.steps[1];
  const a = R.addNote(s, { stepId: st.id, col: st.columns[1].id, text: 'a' });
  const next = JSON.parse(JSON.stringify(s.steps));
  next[1].columns = [next[1].columns[0]];
  R.updateSession(s, { steps: next });
  assert.equal(a.col, st.columns[0].id);
  R.updateSession(s, { steps: [s.steps[0], s.steps[2]] });
  assert.equal(s.notes.length, 0);
  assert.throws(() => R.updateSession(s, { name: ' ' }), /nom/);
});

test('formats prédéfinis : thème, couleurs de colonnes, ice-breaker piochant dans le pool', () => {
  const all = R.builtinView();
  assert.deepEqual([...new Set(all.map(b => b.theme))], ['sobre']);   // le rendu par défaut est le cadre sobre ; les décors se choisissent à la création
  const ssc = all.find(b => b.id === 'builtin-ssc');
  assert.deepEqual(ssc.steps.find(s => s.kind === 'postits').columns.map(c => c.color), ['green', 'red', 'blue']);
  const draw = ssc.steps.find(s => s.kind === 'draw');
  assert.equal(draw.draw, 'icebreaker');
  assert.equal(draw.seconds, 30);
});

test('tirage au sort : type connu, questions obligatoires pour un tirage de question', () => {
  assert.throws(() => R.cleanSteps([{ kind: 'draw', title: 'x', draw: 'zz' }]), /tirage/);
  assert.throws(() => R.cleanSteps([{ kind: 'draw', title: 'x', draw: 'question', questions: [' '] }]), /au moins une question/);
  const s = R.cleanSteps([{ kind: 'draw', title: 'x', draw: 'question', questions: [' A ', '', 'B'] }, { kind: 'draw', title: 'y', draw: 'member' }]);
  assert.deepEqual(s[0].questions, ['A', 'B']);
  assert.equal(s[1].questions, undefined);
  const c = R.copySteps(s);
  c[0].questions.push('C');
  assert.equal(s[0].questions.length, 2, 'la copie ne partage pas les questions');
});

test('couleur de colonne et pictogramme contrôlés', () => {
  assert.throws(() => R.cleanSteps([{ kind: 'postits', title: 'x', columns: [{ label: 'a', color: 'fuchsia' }] }]), /Couleur/);
  const s = R.cleanSteps([{ kind: 'postits', title: 'x', icon: '🎯', columns: [{ label: 'a', color: 'teal' }] }]);
  assert.equal(s[0].columns[0].color, 'teal');
  assert.equal(s[0].icon, '🎯');
});

test('décor : thème connu, image PNG/JPEG/WebP réduite seulement ; la séance reprend celui du déroulé', () => {
  const img = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
  assert.throws(() => R.createTemplate({ name: 'x', steps: steps(), theme: 'disco' }), /Thème/);
  assert.throws(() => R.createTemplate({ name: 'x', steps: steps(), bgImage: 'http://x/y.png' }), /Image non valide/);
  assert.throws(() => R.createTemplate({ name: 'x', steps: steps(), bgImage: 'data:image/svg+xml;base64,AAAA' }), /Image non valide/);
  assert.throws(() => R.createTemplate({ name: 'x', steps: steps(), bgImage: 'data:image/png;base64,' + 'A'.repeat(900000) }), /trop lourde/);
  const t = R.createTemplate({ name: 'x', steps: steps(), theme: 'ocean', bgImage: img });
  assert.equal(R.createTemplate({ name: 'y', steps: steps() }).theme, 'sobre', 'sobre par défaut');
  const s = R.createSession({ sprintId: 1, sprintName: 'S1' }, t);
  assert.equal(s.theme, 'ocean');
  assert.equal(s.bgImage, img);
  R.updateSession(s, { theme: 'jungle', bgImage: '' });
  assert.equal(s.theme, 'jungle');
  assert.equal(s.bgImage, '');
  assert.equal(R.createSession({ sprintId: 1, theme: 'espace' }, t).theme, 'espace', 'le choix de la séance l\'emporte');
});

test('réactions : ajout, retrait, disparition à zéro, émoji connu', () => {
  const s = session(), n = R.addNote(s, { stepId: s.steps[1].id, text: 'a' });
  R.updateNote(s, n.id, { react: '🔥' }); R.updateNote(s, n.id, { react: '🔥' }); R.updateNote(s, n.id, { react: '👏' });
  assert.deepEqual(n.reactions, { '🔥': 2, '👏': 1 });
  R.updateNote(s, n.id, { unreact: '👏' });
  assert.deepEqual(n.reactions, { '🔥': 2 });
  R.updateNote(s, n.id, { unreact: '👏' });
  assert.deepEqual(n.reactions, { '🔥': 2 });
  assert.throws(() => R.updateNote(s, n.id, { react: '💩' }), /Réaction/);
});

test('tableau libre : décor connu, colonnes, image seulement pour un décor personnel', () => {
  const board = (x = {}) => ({ kind: 'board', title: 'Route', scene: 'route', columns: [{ label: 'a' }], ...x });
  assert.throws(() => R.cleanSteps([board({ scene: 'lune' })]), /décor inconnu/);
  assert.throws(() => R.cleanSteps([board({ columns: [] })]), /colonnes/);
  assert.equal(R.cleanSteps([board({ bgImage: 'data:image/png;base64,AAAA' })])[0].bgImage, '', 'image ignorée pour un décor prédéfini');
  const s = R.cleanSteps([board({ scene: 'custom', bgImage: 'data:image/png;base64,AAAA' })]);
  assert.equal(s[0].bgImage, 'data:image/png;base64,AAAA');
  assert.throws(() => R.cleanSteps([board({ scene: 'custom', bgImage: 'http://x/y.png' })]), /Image non valide/);
  assert.ok(R.builtinView().filter(b => b.steps.some(x => x.kind === 'board')).length >= 2);
});

test('tableau libre : les post-its ont une position (en %), bornée, déplaçable ; pas de position ailleurs', () => {
  const s = R.createSession({ sprintId: 1, sprintName: 'S1' }, { name: 'x', steps: [{ kind: 'board', title: 'B', scene: 'route', columns: [{ label: 'a' }] }, ...steps()] });
  const b = s.steps[0];
  const n = R.addNote(s, { stepId: b.id, text: 'a', x: 40.26, y: 200 });
  assert.equal(n.x, 40.3);
  assert.equal(n.y, 95, 'borné');
  assert.equal(R.addNote(s, { stepId: b.id, text: 'b' }).x, 10, 'position par défaut');
  R.updateNote(s, n.id, { x: -5, y: 12 });
  assert.deepEqual([n.x, n.y], [0, 12]);
  const p = R.addNote(s, { stepId: s.steps[2].id, text: 'p', x: 50 });
  assert.equal(p.x, undefined);
  R.updateNote(s, p.id, { x: 50 });
  assert.equal(p.x, undefined);
});

/* ---- Animation « pro » : check-in, ice-breaker, historique, réactions ---- */

const sessionWith = extra => R.createSession({ sprintId: 1, sprintName: 'S1' }, { name: 'T', steps: [
  { kind: 'checkin', title: 'Check-in', minutes: 3 },
  { kind: 'draw', draw: 'icebreaker', title: 'Brise-glace', minutes: 4 },
  { kind: 'postits', title: 'Collecte', minutes: 10, columns: [{ label: 'A' }] },
  ...(extra || []),
] });

test('étape check-in valide ; ice-breaker : catégories inconnues écartées, secondes bornées, aucune question exigée', () => {
  const [ci] = R.cleanSteps([{ kind: 'checkin', title: 'Check-in', minutes: 3 }]);
  assert.equal(ci.kind, 'checkin');
  const ice = (extra = {}) => R.cleanSteps([{ kind: 'draw', draw: 'icebreaker', title: 'Brise-glace', ...extra }])[0];
  assert.deepEqual(ice({ categories: ['fun', 'zzz', 'sprint'] }).categories, ['fun', 'sprint']);
  assert.deepEqual(ice().categories, []);
  assert.equal(ice({ seconds: 5 }).seconds, 10);
  assert.equal(ice({ seconds: 500 }).seconds, 120);
  assert.equal(ice().seconds, 30);
  assert.equal(ice().questions, undefined);
});

test('ancien tirage de question avec liste : toujours valide', () => {
  const qs = Array.from({ length: 8 }, (_, i) => `Question ${i} ?`);
  const [d] = R.cleanSteps([{ kind: 'draw', draw: 'question', title: 'Brise-glace', questions: qs }]);
  assert.deepEqual(d.questions, qs);
});

test('copie d\'un déroulé : les catégories de l\'ice-breaker sont copiées, pas partagées', () => {
  const src = R.cleanSteps([{ kind: 'draw', draw: 'icebreaker', title: 'B', categories: ['fun'] }]);
  const copy = R.copySteps(src);
  copy[0].categories.push('sprint');
  assert.deepEqual(src[0].categories, ['fun']);
});

test('check-in : enregistre, remplace, retire ; étape, membre et météo contrôlés', () => {
  const s = sessionWith();
  assert.deepEqual(s.checkins, {});
  assert.deepEqual(s.asked, []);
  const ci = s.steps[0].id;
  assert.deepEqual(R.setCheckin(s, { stepId: ci, member: 'Alice', weather: 'soleil' }), { Alice: 'soleil' });
  assert.deepEqual(R.setCheckin(s, { stepId: ci, member: 'Alice', weather: 'orage' }), { Alice: 'orage' });
  assert.deepEqual(R.setCheckin(s, { stepId: ci, member: 'Alice', weather: '' }), {});
  assert.throws(() => R.setCheckin(s, { stepId: 'nope', member: 'A', weather: 'soleil' }), /étape/i);
  assert.throws(() => R.setCheckin(s, { stepId: s.steps[2].id, member: 'A', weather: 'soleil' }), /check-in/i);
  assert.throws(() => R.setCheckin(s, { stepId: ci, member: ' ', weather: 'soleil' }), /membre/i);
  assert.throws(() => R.setCheckin(s, { stepId: ci, member: 'A', weather: 'neige' }), /météo/i);
  assert.equal(R.setCheckin(s, { stepId: ci, member: 'x'.repeat(100), weather: 'nuage' })['x'.repeat(60)], 'nuage');
});

test('check-in : séance ancienne sans champ checkins acceptée', () => {
  const s = sessionWith();
  delete s.checkins; delete s.asked;
  assert.deepEqual(R.setCheckin(s, { stepId: s.steps[0].id, member: 'A', weather: 'soleil' }), { A: 'soleil' });
  R.recordAsked(s, { id: 'q1', text: 'Une question ?' });
  assert.equal(s.asked.length, 1);
});

test('historique des questions : le texte est conservé, plafonné à 200 entrées récentes', () => {
  const s = sessionWith();
  for (let i = 0; i < 205; i++) R.recordAsked(s, { id: `q${i}`, text: `Question ${i} ?` }, '2026-01-01T10:00:00Z');
  assert.equal(s.asked.length, 200);
  assert.equal(s.asked[0].q, 'q5');
  assert.equal(s.asked[199].text, 'Question 204 ?');
  assert.equal(s.asked[199].at, '2026-01-01T10:00:00Z');
});

test('retirer l\'étape check-in efface ses réponses', () => {
  const s = sessionWith();
  R.setCheckin(s, { stepId: s.steps[0].id, member: 'A', weather: 'soleil' });
  R.updateSession(s, { steps: s.steps.slice(1) });
  assert.deepEqual(s.checkins, {});
});

test('réactions : 4 à l\'ajout ; une ancienne réaction reste retirable', () => {
  const s = sessionWith();
  const col = s.steps[2].columns[0].id;
  const n = R.addNote(s, { stepId: s.steps[2].id, col, text: 'Un post-it' });
  for (const e of ['👍', '🔥', '👏', '💡']) R.updateNote(s, n.id, { react: e });
  assert.deepEqual(Object.keys(n.reactions).sort(), ['👍', '👏', '💡', '🔥'].sort());
  assert.throws(() => R.updateNote(s, n.id, { react: '😂' }), /Réaction/);
  assert.throws(() => R.updateNote(s, n.id, { react: '❤️' }), /Réaction/);
  n.reactions['❤️'] = 2;   // enregistrée avant la refonte
  R.updateNote(s, n.id, { unreact: '❤️' });
  assert.equal(n.reactions['❤️'], 1);
  R.updateNote(s, n.id, { unreact: '❤️' });
  assert.equal(n.reactions['❤️'], undefined);
  assert.throws(() => R.updateNote(s, n.id, { unreact: '🤖' }), /Réaction/);
});

/* ---- ROTI : utilité de la rétro, un vote de 1 à 5 par personne présente ---- */

const rotiSession = (answers = { Alice: 'soleil', Bob: 'nuage' }) => {
  const s = R.createSession({ sprintId: 1, sprintName: 'S1' }, { name: 'T', steps: [
    { kind: 'checkin', title: 'Check-in', minutes: 3 },
    { kind: 'roti', title: 'ROTI', minutes: 3 },
    { kind: 'text', title: 'Clôture', minutes: 2 },
  ] });
  for (const [member, weather] of Object.entries(answers)) R.setCheckin(s, { stepId: s.steps[0].id, member, weather });
  return s;
};

test('étape ROTI valide ; la séance démarre sans vote', () => {
  const s = rotiSession();
  assert.equal(s.steps[1].kind, 'roti');
  assert.deepEqual(s.roti, {});
});

test('personnes présentes : celles du check-in, sinon l\'équipe active', () => {
  assert.deepEqual(R.rotiEligible(rotiSession(), ['Cara']), ['Alice', 'Bob']);
  assert.deepEqual(R.rotiEligible(rotiSession({}), ['Cara', 'Dan']), ['Cara', 'Dan']);
  assert.deepEqual(R.rotiEligible(rotiSession({}), []), []);
});

test('ROTI : un vote par présent (le second remplace le premier), retrait avec la note 0', () => {
  const s = rotiSession(), id = s.steps[1].id;
  assert.deepEqual(R.setRoti(s, { stepId: id, member: 'Alice', score: 4 }, []), { Alice: 4 });
  assert.deepEqual(R.setRoti(s, { stepId: id, member: 'Alice', score: 2 }, []), { Alice: 2 });
  assert.deepEqual(R.setRoti(s, { stepId: id, member: 'Bob', score: 5 }, []), { Alice: 2, Bob: 5 });
  assert.deepEqual(R.setRoti(s, { stepId: id, member: 'Alice', score: 0 }, []), { Bob: 5 });
  assert.equal(Object.keys(s.roti[id]).length <= R.rotiEligible(s, []).length, true);
});

test('ROTI : le nombre de votes est limité aux présents', () => {
  const s = rotiSession(), id = s.steps[1].id;
  assert.throws(() => R.setRoti(s, { stepId: id, member: 'Zed', score: 3 }, ['Zed']), /présent/i);   // absent du check-in : refusé même s'il est dans l'équipe
  const t = rotiSession({});
  assert.deepEqual(R.setRoti(t, { stepId: t.steps[1].id, member: 'Cara', score: 3 }, ['Cara']), { Cara: 3 });
  assert.throws(() => R.setRoti(t, { stepId: t.steps[1].id, member: 'Alice', score: 3 }, ['Cara']), /présent/i);
  assert.throws(() => R.setRoti(t, { stepId: t.steps[1].id, member: 'Cara', score: 3 }, []), /personne|présent/i);
});

test('ROTI : note, membre et étape contrôlés', () => {
  const s = rotiSession(), id = s.steps[1].id;
  assert.throws(() => R.setRoti(s, { stepId: id, member: 'Alice', score: 6 }, []), /note/i);
  assert.throws(() => R.setRoti(s, { stepId: id, member: 'Alice', score: 2.5 }, []), /note/i);
  assert.throws(() => R.setRoti(s, { stepId: id, member: ' ', score: 3 }, []), /membre/i);
  assert.throws(() => R.setRoti(s, { stepId: 'nope', member: 'Alice', score: 3 }, []), /étape/i);
  assert.throws(() => R.setRoti(s, { stepId: s.steps[2].id, member: 'Alice', score: 3 }, []), /ROTI/);
});

test('ROTI : séance ancienne sans champ roti acceptée, ancien format par comptage écarté ; retirer l\'étape efface les votes', () => {
  const s = rotiSession(), id = s.steps[1].id;
  s.roti = { [id]: { 1: 0, 2: 0, 3: 0, 4: 1, 5: 0 } };   // première version de la branche : comptage par note
  assert.deepEqual(R.setRoti(s, { stepId: id, member: 'Alice', score: 3 }, []), { Alice: 3 });
  delete s.roti;
  R.setRoti(s, { stepId: id, member: 'Bob', score: 3 }, []);
  assert.deepEqual(s.roti[id], { Bob: 3 });
  R.updateSession(s, { steps: s.steps.filter(x => x.kind !== 'roti') });
  assert.deepEqual(s.roti, {});
});

test('étape résumé de clôture valide, sans champ propre', () => {
  const [st] = R.cleanSteps([{ kind: 'summary', title: 'Clôture', minutes: 3, text: 'Merci à toutes et à tous.' }]);
  assert.equal(st.kind, 'summary');
  assert.equal(st.text, 'Merci à toutes et à tous.');
});

test('décors : 15 au choix, tous acceptés, un décor inconnu refusé', () => {
  assert.ok(R.THEMES.length >= 15, `seulement ${R.THEMES.length} décors`);
  assert.equal(new Set(R.THEMES).size, R.THEMES.length);
  assert.equal(R.THEMES[0], 'sobre');
  for (const t of ['sobre', 'ocean', 'espace', 'cinema', 'jungle', 'aurore', 'sunset', 'montagne', 'ville', 'dunes', 'zen', 'blueprint', 'graphite', 'volcan', 'papier']) {
    assert.equal(R.createTemplate({ name: 'x', steps: steps(), theme: t }).theme, t, t);
  }
  assert.throws(() => R.createTemplate({ name: 'x', steps: steps(), theme: 'disco' }), /Thème/);
});

/* ----------------------------- Étape Regrouper et thèmes ----------------------------- */

const flowG = () => [
  { id: 'c1', kind: 'postits', title: 'Collecte', minutes: 10, vote: true, columns: [{ label: 'Start' }, { label: 'Stop' }] },
  { id: 'g1', kind: 'group', title: 'Regrouper', minutes: 5, source: 'c1' },
  { kind: 'actions', title: 'Décider', minutes: 5 },
];
const sessionG = () => R.createSession({ sprintId: 1, sprintName: 'S1' }, { name: 'T', steps: flowG() });

test('étape group valide ; refusée sans source, source inconnue, vers une étape text ou board, avant sa collecte, ou en double', () => {
  const ok = R.cleanSteps(flowG());
  assert.equal(ok[1].kind, 'group');
  assert.equal(ok[1].source, 'c1');
  const g = (extra = {}) => ({ kind: 'group', title: 'Regrouper', ...extra });
  const col = { id: 'c1', kind: 'postits', title: 'C', columns: [{ label: 'A' }] };
  assert.throws(() => R.cleanSteps([col, g()]), /collecte/i);
  assert.throws(() => R.cleanSteps([col, g({ source: 'zzz' })]), /collecte/i);
  assert.throws(() => R.cleanSteps([{ id: 't1', kind: 'text', title: 'T' }, g({ source: 't1' })]), /collecte/i);
  assert.throws(() => R.cleanSteps([{ id: 'b1', kind: 'board', title: 'B', scene: 'route', columns: [{ label: 'A' }] }, g({ source: 'b1' })]), /collecte/i);
  assert.throws(() => R.cleanSteps([g({ source: 'c1' }), col]), /collecte/i);
  assert.throws(() => R.cleanSteps([col, g({ source: 'c1' }), g({ source: 'c1' })]), /déjà/i);
});

test('copySteps : le source de la copie pointe vers la collecte copiée', () => {
  const copy = R.copySteps(R.cleanSteps(flowG()));
  assert.notEqual(copy[0].id, 'c1');
  assert.equal(copy[1].source, copy[0].id);
});

test('séance : themes {} à la création ; une séance ancienne sans themes se modifie', () => {
  const s = sessionG();
  assert.deepEqual(s.themes, {});
  const old = sessionG();
  delete old.themes;
  const n = R.addNote(old, { stepId: old.steps[0].id, text: 'a' });
  assert.equal(R.updateNote(old, n.id, { theme: '' }).theme || '', '');
  assert.doesNotThrow(() => R.updateSession(old, { name: 'x' }));
});

test('updateNote theme : valide enregistré, vide retire, inconnu refusé, étape board refuse', () => {
  const G = require('../retro-groupes');
  const s = sessionG();
  const n = R.addNote(s, { stepId: s.steps[0].id, text: 'a' });
  const t = G.addTheme(s, { stepId: s.steps[0].id, name: 'Outils' });
  assert.equal(R.updateNote(s, n.id, { theme: t.id }).theme, t.id);
  assert.equal(R.updateNote(s, n.id, { theme: '' }).theme, '');
  assert.throws(() => R.updateNote(s, n.id, { theme: 'inconnu' }), /Thème inconnu/);
  const b = R.createSession({}, { name: 'B', steps: [{ kind: 'board', title: 'B', scene: 'route', columns: [{ label: 'A' }] }] });
  const bn = R.addNote(b, { stepId: b.steps[0].id, text: 'x' });
  assert.throws(() => R.updateNote(b, bn.id, { theme: 'abc' }), /Thème inconnu/);
});

test('updateSession : retirer l\'étape group supprime ses thèmes et vide theme ; les votes sont conservés', () => {
  const G = require('../retro-groupes');
  const s = sessionG();
  const n = R.addNote(s, { stepId: s.steps[0].id, text: 'a' });
  const t = G.addTheme(s, { stepId: s.steps[0].id, name: 'Outils' });
  R.updateNote(s, n.id, { theme: t.id });
  R.updateNote(s, n.id, { vote: 1 });
  R.updateSession(s, { steps: s.steps.filter(x => x.kind !== 'group') });
  assert.deepEqual(s.themes, {});
  assert.equal(s.notes[0].theme, '');
  assert.equal(s.notes[0].votes, 1);
});

test('étape « Vote » : exige une collecte placée avant ; les formats en ajoutent une après la collecte', () => {
  const col = [{ label: 'A' }];
  assert.throws(() => R.cleanSteps([{ kind: 'vote', title: 'V', source: 'x' }]), /collecte à voter/);
  const ok = R.cleanSteps([{ id: 'c', kind: 'postits', title: 'C', columns: col.map(x => ({ ...x, id: 'k' })) }, { kind: 'vote', title: 'V', source: 'c' }]);
  assert.equal(ok[1].source, 'c');
  const flow = R.builtinView()[0].steps, i = flow.findIndex(x => x.kind === 'postits');
  assert.equal(flow[i + 1].kind, 'vote'); assert.equal(flow[i + 1].source, flow[i].id);
});

test('le Scrum Master ne dispose que de 3 voix (ou `votes`) sur une collecte', () => {
  const s = R.createSession({ name: 'R', sprintId: 1, sprintName: 'S' }, { name: 'D', steps: [{ kind: 'postits', title: 'C', minutes: 5, vote: true, votes: 3, columns: [{ label: 'A' }] }] });
  const id = s.steps[0].id, a = R.addNote(s, { stepId: id, text: 'a' }), b = R.addNote(s, { stepId: id, text: 'b' });
  for (let i = 0; i < 3; i++) R.updateNote(s, i < 2 ? a.id : b.id, { vote: 1 });
  assert.throws(() => R.updateNote(s, b.id, { vote: 1 }), /utilisé vos 3 voix/);
  R.updateNote(s, a.id, { vote: -1 });
  assert.equal(R.updateNote(s, b.id, { vote: 1 }).votes, 2);
  assert.throws(() => R.updateNote(s, a.id, { vote: -1 }) && R.updateNote(s, a.id, { vote: -1 }), /pas voté/);
});
