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
    assert.ok(b.steps.some(s => s.kind === 'postits'), b.name);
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
