'use strict';
// Sélecteur d'équipe du bandeau (web/equipes.js) : présence, entrées, sélection, échappement.
const test = require('node:test');
const assert = require('node:assert/strict');
const { chargerFront } = require('./helpers/front');

const S = { view: 'home' };
const f = chargerFront(['socle-base.js', 'palette.js', 'equipes.js'], { S }).expose('teamSwitchHTML', 'TEAM_OVERVIEW');
const equipe = (id, boardName) => ({ id, boardName });
const client = (...t) => ({ teams: t });
const a = id => ({ teamInfo: { id } });

test('une seule équipe : aucun sélecteur', () => assert.equal(f.teamSwitchHTML(client(equipe('t1', 'Alpha')), a('t1')), ''));
test('aucune équipe listée : aucun sélecteur', () => assert.equal(f.teamSwitchHTML({}, a('t1')), ''));

test('deux équipes : une entrée par équipe puis la vue d’ensemble en dernier, équipe active sélectionnée', () => {
  S.view = 'home';
  const h = f.teamSwitchHTML(client(equipe('t1', 'Alpha'), equipe('t2', 'Bêta')), a('t2'));
  const opts = [...h.matchAll(/<option value="([^"]*)" (selected)?[^>]*>([^<]*)<\/option>/g)].map(m => [m[1], !!m[2], m[3]]);
  assert.deepEqual(opts, [['t1', false, 'Alpha'], ['t2', true, 'Bêta'], ['__overview', false, 'Vue d’ensemble des équipes…'], ['__add', false, '＋ Ajouter une équipe…']]);
  assert.match(h, /class="team-switch cfg"/, 'classe cfg : masqué en présentation');
  assert.match(h, /aria-label="Équipe active"/);
});

test('vue d’ensemble ouverte : le sélecteur l’indique', () => {
  S.view = 'teams';
  const h = f.teamSwitchHTML(client(equipe('t1', 'Alpha'), equipe('t2', 'Bêta')), a('t1'));
  assert.match(h, /<option value="__overview" selected>/);
  assert.doesNotMatch(h, /<option value="t1" selected>/);
});

test('un nom d’équipe venu de Jira est échappé', () => {
  S.view = 'home';
  const h = f.teamSwitchHTML(client(equipe('t1', '<img src=x onerror=alert(1)>'), equipe('t2', 'B')), a('t1'));
  assert.doesNotMatch(h, /<img/);
});

test('un nom de board très long : nom complet en infobulle du sélecteur', () => {
  S.view = 'home';
  const long = 'Tableau de la très grande équipe plateforme '.repeat(6).trim();
  const h = f.teamSwitchHTML(client(equipe('t1', long), equipe('t2', 'B')), a('t1'));
  assert.ok(h.includes(`title="Équipe : ${long}"`), 'infobulle du sélecteur');
});

test('l’infobulle du nom d’équipe est échappée (guillemet, balise)', () => {
  S.view = 'home';
  const h = f.teamSwitchHTML(client(equipe('t1', '"><img src=x onerror=alert(1)>'), equipe('t2', 'B')), a('t1'));
  assert.doesNotMatch(h, /<img/);
  assert.ok(h.includes('title="Équipe : &quot;&gt;&lt;img src=x onerror=alert(1)&gt;"'), 'infobulle échappée');
});
