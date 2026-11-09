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
  R.updateNote(s, n.id, { vote: -1 });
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

test('formats prédéfinis : thème, couleurs de colonnes, brise-glace tirant une question', () => {
  const all = R.builtinView();
  assert.deepEqual([...new Set(all.map(b => b.theme))].sort(), ['cinema', 'espace', 'jungle', 'ocean', 'sobre']);
  const ssc = all.find(b => b.id === 'builtin-ssc');
  assert.deepEqual(ssc.steps.find(s => s.kind === 'postits').columns.map(c => c.color), ['green', 'red', 'blue']);
  const draw = ssc.steps.find(s => s.kind === 'draw');
  assert.equal(draw.draw, 'question');
  assert.ok(draw.questions.length >= 5);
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
