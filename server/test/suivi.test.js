'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../suivi');

const TODAY = '2026-11-09'; // un lundi

test('action : libellé obligatoire, échéance valide, ouverte par défaut', () => {
  assert.throws(() => S.createAction({ text: '  ' }, TODAY), /obligatoire/);
  assert.throws(() => S.createAction({ text: 'x', due: '12/11' }, TODAY), /échéance/);
  const a = S.createAction({ text: ' Réduire les PR en attente ', owner: 'Sam', due: '2026-11-20', sprintId: '42', sprintName: 'Sprint 42' }, TODAY);
  assert.equal(a.text, 'Réduire les PR en attente');
  assert.equal(a.status, 'open');
  assert.equal(a.sprintId, 42);
  assert.match(a.id, /^[0-9a-f]{16}$/);
});

test('action : fermer date la clôture, rouvrir l\'efface, statut inconnu refusé', () => {
  const a = S.createAction({ text: 'x' }, TODAY);
  S.updateAction(a, { status: 'done' }, TODAY);
  assert.equal(a.closedAt, TODAY);
  S.updateAction(a, { status: 'done' }, '2026-11-12');
  assert.equal(a.closedAt, TODAY, 'refermer ne change pas la date');
  S.updateAction(a, { status: 'open' }, TODAY);
  assert.equal(a.closedAt, '');
  assert.throws(() => S.updateAction(a, { status: 'oups' }, TODAY), /inconnu/);
  assert.throws(() => S.updateAction(a, { text: '' }, TODAY), /obligatoire/);
});

test('action en retard : ouverte avec une échéance dépassée seulement', () => {
  const a = S.createAction({ text: 'x', due: '2026-11-06' }, TODAY);
  assert.equal(S.isLateAction(a, TODAY), true);
  assert.equal(S.isLateAction(a, '2026-11-06'), false);
  S.updateAction(a, { status: 'dropped' }, TODAY);
  assert.equal(S.isLateAction(a, TODAY), false);
  assert.equal(S.isLateAction(S.createAction({ text: 'y' }, TODAY), TODAY), false, 'sans échéance');
});

test('actions reprises en rétro : seulement celles de sprints plus anciens, ouvertes d\'abord', () => {
  const mk = (text, sprintId, status, due = '') => ({ ...S.createAction({ text, sprintId, due }, TODAY), status });
  const list = [mk('ancienne faite', 40, 'done'), mk('ancienne ouverte tard', 41, 'open', '2026-12-01'), mk('ancienne ouverte tôt', 41, 'open', '2026-11-10'),
    mk('du sprint courant', 42, 'open'), mk('future', 43, 'open')];
  assert.deepEqual(S.carriedActions(list, 42).map(a => a.text), ['ancienne ouverte tôt', 'ancienne ouverte tard', 'ancienne faite']);
});

test('impediment : libellé, clé Jira et date d\'ouverture contrôlés', () => {
  assert.throws(() => S.createImpediment({ text: '' }, TODAY), /obligatoire/);
  assert.throws(() => S.createImpediment({ text: 'x', key: 'pay12' }, TODAY), /clé/);
  assert.throws(() => S.createImpediment({ text: 'x', openedAt: '2026-12-01' }, TODAY), /ouverture/);
  const x = S.createImpediment({ text: 'Env de recette HS', key: 'pay-12', owner: 'Léa' }, TODAY);
  assert.equal(x.key, 'PAY-12');
  assert.equal(x.openedAt, TODAY);
  assert.equal(x.resolvedAt, '');
});

test('impediment : âge en jours ouvrés, figé à la levée, « ancien » à partir de 3 jours', () => {
  const x = S.createImpediment({ text: 'x', openedAt: '2026-11-04' }, TODAY); // mercredi
  assert.equal(S.impedimentAge(x, TODAY), 3); // jeu, ven, lun
  assert.equal(S.isStaleImpediment(x, TODAY), true);
  assert.equal(S.isStaleImpediment(x, '2026-11-05'), false);
  S.updateImpediment(x, { resolved: true, resolution: ' Redémarré par l\'infra ' }, '2026-11-06');
  assert.equal(x.resolvedAt, '2026-11-06');
  assert.equal(x.resolution, 'Redémarré par l\'infra');
  assert.equal(S.impedimentAge(x, '2026-12-31'), 2, 'âge figé à la levée');
  assert.equal(S.isStaleImpediment(x, TODAY), false, 'un impediment levé n\'est plus à surveiller');
  S.updateImpediment(x, { resolved: false }, TODAY);
  assert.equal(x.resolvedAt, '');
  assert.equal(x.resolution, '');
});

test('impediments triés : ouverts du plus ancien au plus récent, puis levés du plus récent au plus ancien', () => {
  const mk = (text, openedAt, resolvedAt = '') => ({ ...S.createImpediment({ text, openedAt }, TODAY), resolvedAt });
  const list = [mk('levé tôt', '2026-10-01', '2026-10-05'), mk('récent', '2026-11-06'), mk('levé tard', '2026-10-20', '2026-11-02'), mk('ancien', '2026-11-02')];
  assert.deepEqual(S.sortImpediments(list).map(x => x.text), ['ancien', 'récent', 'levé tard', 'levé tôt']);
});

test('action close : texte, responsable, échéance et note figés ; seule la réouverture est permise', () => {
  const a = S.createAction({ text: 'x', owner: 'Sam' }, TODAY);
  S.updateAction(a, { status: 'done' }, TODAY);
  for (const k of ['text', 'owner', 'due', 'note']) assert.throws(() => S.updateAction(a, { [k]: k === 'due' ? '2026-12-01' : 'y' }, TODAY), /close/, k);
  assert.equal(a.text, 'x');
  S.updateAction(a, { status: 'open' }, TODAY);
  S.updateAction(a, { text: 'modifiée' }, TODAY);
  assert.equal(a.text, 'modifiée');
  S.updateAction(a, { status: 'dropped' }, TODAY);
  assert.throws(() => S.updateAction(a, { owner: 'Léa' }, TODAY), /close/, 'une action abandonnée est figée aussi');
});

test('impediment levé : texte, responsable, ticket et résolution figés ; seule la réouverture est permise', () => {
  const x = S.createImpediment({ text: 'x', owner: 'Léa' }, TODAY);
  S.updateImpediment(x, { resolution: 'fait', resolved: true }, TODAY);
  for (const k of ['text', 'owner', 'key', 'resolution']) assert.throws(() => S.updateImpediment(x, { [k]: 'PAY-1' }, TODAY), /levé/, k);
  assert.equal(x.resolution, 'fait');
  S.updateImpediment(x, { resolved: false }, TODAY);
  S.updateImpediment(x, { text: 'modifié' }, TODAY);
  assert.equal(x.text, 'modifié');
});
