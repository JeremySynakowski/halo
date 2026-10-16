'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const TDT = require('../tourdetable');

const buf = fs.readFileSync(path.join(__dirname, 'fixtures', 'tour-de-table.xlsx'));
const TODAY = '2030-01-08';

function team() {
  const names = ['Alice Martin', 'Bruno Petit', 'Chloé Durand', 'David Roux', 'Emma Leroy', 'Farid Benali', 'Gaëlle Simon'];
  return {
    members: names.map((name, i) => ({ id: 'm' + i, name, active: true })),
    daily: { date: TODAY, personal: { m0: { weather: 'nuage' } }, absent: {} },
  };
}

test('lecture du classeur : colonnes repérées par leur titre, dates Excel et texte', () => {
  const e = TDT.parseTourDeTable(buf);
  const byName = Object.fromEntries(e.map(x => [x.name, x]));
  assert.equal(byName['Alice Martin'].weather, 'soleil');
  assert.equal(byName['Alice Martin'].date, TODAY);
  assert.equal(byName['bruno petit'].needHelp, true);
  assert.equal(byName['bruno petit'].comment, "Bloqué par l'API & la recette");
  assert.equal(byName['Emma Leroy'].date, TODAY); // date saisie en texte « 08/01/2030 »
  assert.equal(byName['Chloé Durand'].weather, 'absent');
});

test("aperçu : seules les saisies du jour, noms rapprochés sans tenir compte de la casse", () => {
  const plan = TDT.planImport(team(), TDT.parseTourDeTable(buf), TODAY);
  assert.deepEqual(plan.updates.map(u => [u.name, u.weather, u.change]), [
    ['Alice Martin', 'soleil', 'remplace'],
    ['Bruno Petit', 'orage', 'nouveau'],
    ['Chloé Durand', 'absent', 'nouveau'],
    ['Emma Leroy', 'brouillard', 'nouveau'],
  ]);
  assert.equal(plan.updates.find(u => u.name === 'Emma Leroy').needHelp, false); // aide seulement en orage
  assert.deepEqual(plan.unknown.map(u => u.name), ['Nouveau Venu']);
  assert.deepEqual(plan.invalid.map(i => i.value), ['Grêle']);
  assert.deepEqual(plan.ignored.map(i => i.name), ['David Roux', 'Gaëlle Simon']);
});

test('application : météos, absences, aide et membres inconnus ajoutés sur demande', () => {
  const t = team();
  const plan = TDT.planImport(t, TDT.parseTourDeTable(buf), TODAY);
  assert.equal(TDT.applyImport(t, plan, true), 5);
  assert.equal(t.daily.personal.m0.weather, 'soleil');
  assert.equal(t.daily.personal.m0.source, 'excel');
  assert.equal(t.daily.personal.m1.needHelp, true);
  assert.equal(t.daily.absent.m2, true);
  assert.equal(t.members.at(-1).name, 'Nouveau Venu');
  const t2 = team();
  TDT.applyImport(t2, TDT.planImport(t2, TDT.parseTourDeTable(buf), TODAY), false);
  assert.equal(t2.members.length, 7);
});

test("fichier qui n'est pas un classeur", () => {
  assert.throws(() => TDT.parseTourDeTable(Buffer.from('pas un zip')), /classeur Excel/);
});
