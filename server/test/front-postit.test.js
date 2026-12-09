'use strict';
// Post-it partagé (#150) : contrat de web/partage/postit.js, et preuve que les trois écrans l'appellent sans copie locale.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { WEB, chargerFront } = require('./helpers/front');

const { postitHTML, postitTilt } = chargerFront(['partage/postit.js']).expose('postitHTML', 'postitTilt');
const lire = (...p) => fs.readFileSync(path.join(WEB, ...p), 'utf8');

test('état normal : classes, texte et inclinaison déduite de l’identifiant', () => {
  const h = postitHTML({ id: 'a1b2', text: 'Bravo' });
  assert.match(h, /^<div class="postit" style="--tilt:[-\d.]+deg;">/);
  assert.match(h, /<div class="postit-text">Bravo<\/div>/);
  assert.equal(postitTilt('a1b2'), postitTilt('a1ff'), 'mêmes deux premiers caractères, même inclinaison');
  assert.equal(postitHTML({ id: 'a1b2', text: 'x' }), postitHTML({ id: 'a1b2', text: 'x' }), 'même entrée, même rendu sur tous les écrans');
});

test('couleur de colonne, vote, plus voté et à plat', () => {
  const h = postitHTML({ id: '00', text: 'Idée', color: 'pink', win: true, badge: '3 ★', flat: true, meta: ['Thème', '', 'Sam'] });
  assert.match(h, /class="postit pc-pink is-win is-flat"/);
  assert.doesNotMatch(h, /--tilt/, 'à plat : pas d’inclinaison');
  assert.match(h, /<b class="postit-badge">3 ★<\/b>Idée/);
  assert.equal((h.match(/<small class="postit-meta">/g) || []).length, 2, 'une ligne vide n’est pas affichée');
});

test('état caché : le texte réel n’apparaît jamais', () => {
  const h = postitHTML({ id: 'ff', text: 'SECRET', hidden: true, hiddenText: '🔒 Caché' });
  assert.doesNotMatch(h, /SECRET/);
  assert.match(h, /is-hidden/);
  assert.match(h, /🔒 Caché/);
  assert.match(postitHTML({ id: 'ff', text: 'SECRET', hidden: true }), /🔒 Post-it caché/);
});

test('échappement : texte, couleur, badge et lignes sont neutralisés ; les sauts de ligne sont gardés', () => {
  const piege = '<img src=x data-piege onerror=alert(1)>';
  const h = postitHTML({ id: 'zz', text: piege + '\nligne 2', color: '"><img data-piege>', badge: piege, meta: [piege], hiddenText: piege });
  assert.doesNotMatch(h, /<img/);
  assert.match(h, /&lt;img src=x data-piege onerror=alert\(1\)&gt;<br>ligne 2/);
});

test('appelant : attributs, style, lead et foot sont insérés tels quels, à leur place', () => {
  const h = postitHTML({ id: '12', text: 'T', cls: 'rs-note', attrs: 'data-note="12"', style: 'left:5%;top:6%', lead: '<i>L</i>', foot: '<p>F</p>' });
  assert.match(h, /class="postit rs-note" data-note="12" style="--tilt:[-\d.]+deg;left:5%;top:6%"><i>L<\/i><div class="postit-text">T<\/div><p>F<\/p><\/div>$/);
});

test('les trois écrans appellent postitHTML et n’ont plus de copie locale', () => {
  assert.match(lire('retro-themes-vote.js'), /postitHTML\(/, 'animation');
  assert.match(lire('participant', 'participant.js'), /postitHTML\(/, 'page participant');
  assert.match(lire('support.js'), /postitHTML\(/, 'PDF des supports');
  assert.doesNotMatch(lire('retro-themes-vote.js'), /rs-note-text|parseInt\(n\.id\.slice/);
  assert.doesNotMatch(lire('participant', 'participant.js'), /class="note-text|const tilt|const esc|const br\b/);
  assert.doesNotMatch(lire('support.js'), /dk-pi|dk-v\b/);
});

test('les feuilles de l’animation et de la page participant ne redéfinissent ni la palette ni la forme du post-it', () => {
  for (const f of [['css', 'retro-animation.css'], ['participant', 'participant.css']]) {
    const css = lire(...f);
    assert.doesNotMatch(css, /^\.pc-(yellow|blue|orange|red)\s*\{/m, `${f.join('/')} : palette en double`);
    assert.doesNotMatch(css, /^\.(rs-)?note\s*\{[^}]*(background *:|border-radius|box-shadow *:)/m, `${f.join('/')} : forme du post-it en double`);
  }
});

test('l’interface et la page participant chargent le socle partagé, texte d’abord', () => {
  const app = lire('index.html'), pp = lire('participant', 'index.html');
  assert.ok(app.indexOf('partage/texte.js') >= 0 && app.indexOf('partage/texte.js') < app.indexOf('partage/postit.js') && app.indexOf('partage/postit.js') < app.indexOf('socle-base.js'));
  assert.match(app, /<link rel="stylesheet" href="partage\/postit\.css">/);
  assert.ok(pp.indexOf('static/texte.js') >= 0 && pp.indexOf('static/texte.js') < pp.indexOf('static/postit.js') && pp.indexOf('static/postit.js') < pp.indexOf('static/participant.js'));
  assert.match(pp, /static\/postit\.css/);
});

test('partage/postit.css : aucune valeur en dur hors définitions de jetons', () => {
  const css = lire('partage', 'postit.css').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s--[\w-]+:[^;]*;/g, '').replace(/^\.pc-[a-z]+ \{[^}]*\}( \.pc-[a-z]+ \{[^}]*\})?$/gm, '');
  assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b|rgba?\(|(?:margin|padding|gap|border-radius)[a-z-]*:[^;}]*\b[1-9]\d*px/i);
});
