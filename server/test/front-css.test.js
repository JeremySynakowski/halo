'use strict';
// Contrat des feuilles de style : web/index.html face à web/css/ et à docs/structure-web.md.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { WEB } = require('./helpers/front');

const html = fs.readFileSync(path.join(WEB, 'index.html'), 'utf8');
const feuilles = [...html.matchAll(/<link\s+rel="stylesheet"\s+href="([^"]+)"/g)].map(m => m[1]);
const ecrans = feuilles.filter(f => f.startsWith('css/'));

test('index.html charge les jetons d’abord et le thème forcé en dernier', () => {
  assert.equal(feuilles[0], 'suite-tokens.css');
  assert.equal(feuilles[feuilles.length - 1], 'theme-force.css');
  assert.equal(feuilles.includes('style.css'), false, 'style.css est découpé dans web/css/');
});

test('chaque fichier de web/css/ est déclaré une fois dans index.html, et chaque déclaration existe', () => {
  const surDisque = fs.readdirSync(path.join(WEB, 'css')).map(f => 'css/' + f).sort();
  assert.deepEqual([...ecrans].sort(), surDisque, 'fichier absent d’index.html, doublon ou fichier fantôme');
  assert.equal(new Set(feuilles).size, feuilles.length, 'feuille chargée deux fois');
  assert.equal(ecrans[0], 'css/socle.css', 'le socle passe avant les écrans');
});

test('docs/structure-web.md cite chaque feuille de style', () => {
  const doc = fs.readFileSync(path.join(__dirname, '..', '..', 'docs', 'structure-web.md'), 'utf8');
  for (const f of ecrans) assert.ok(doc.includes('`' + f.replace('css/', '') + '`'), `${f} absent de la doc`);
});

test('les jetons de conception sont définis dans suite-tokens.css, et les feuilles les utilisent', () => {
  const jetons = fs.readFileSync(path.join(WEB, 'suite-tokens.css'), 'utf8');
  for (const j of ['--sp-1', '--sp-2', '--sp-3', '--sp-4', '--r-md', '--r-lg', '--r-xl', '--r-pill']) assert.match(jetons, new RegExp(j + ':'), `${j} manquant`);
  const tout = ecrans.map(f => fs.readFileSync(path.join(WEB, f), 'utf8')).join('\n');
  assert.doesNotMatch(tout, /border-radius:\s*999px/, 'rayon de pastille en dur : utiliser var(--r-pill)');
});

// Écrans passés aux jetons (#113) : ni couleur, ni espacement, ni rayon en dur.
const ECRANS_A_JETONS = ['accueil', 'equipes', 'objectifs-tableau', 'objectifs-impediments', 'tableau-complements', 'suivi', 'synchronisation',
  'retro-onglets', 'historique', 'synthese', 'resume', 'tour-de-table'];  // + #114
test('les feuilles Accueil, Équipes, Tableau, Objectifs, Impediments et Suivi n’ont aucune valeur en dur', () => {
  for (const nom of ECRANS_A_JETONS) {
    const css = fs.readFileSync(path.join(WEB, 'css', nom + '.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\[style\*=[^\]]*\]/g, '');  // les sélecteurs d'attribut visent la valeur écrite en ligne par tendances.js
    assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b|rgba?\(/i, `${nom}.css : couleur en dur`);
    assert.doesNotMatch(css, /(?:margin|padding|gap|border-radius)[a-z-]*:[^;}]*\b[1-9]\d*px/, `${nom}.css : espacement ou rayon en dur`);
  }
});

// Rétrospective : les mises en page de retro-animation.css passent aux jetons. Seuls les décors illustrés (palettes et SVG des thèmes) gardent leurs couleurs.
test('retro-animation.css : aucun espacement ni rayon en dur', () => {
  const css = fs.readFileSync(path.join(WEB, 'css', 'retro-animation.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(css, /(?:margin|padding|gap|border-radius)[a-z-]*:[^;}]*\b[1-9]\d*px/, 'espacement ou rayon en dur');
});


// Rétrospective (#114) : hors définitions de jetons et hors décors illustrés (règles `.th-*` et `.pg-*`), plus aucune couleur ni ombre en dur.
const sansCommentaires = css => css.replace(/\r\n/g, '\n').replace(/\/\*[\s\S]*?\*\//g, '');
test('retro-animation.css : aucune couleur en dur hors jetons et décors illustrés', () => {
  const css = sansCommentaires(fs.readFileSync(path.join(WEB, 'css', 'retro-animation.css'), 'utf8')).replace(/\s--[\w-]+:[^;]*;/g, ' ');
  const fautives = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(m => !/\.th-|\.pg-/.test(m[1]) && /#[0-9a-f]{3,8}\b|rgba?\(/i.test(m[2])).map(m => m[1].trim());
  assert.deepEqual(fautives, [], 'couleur en dur : utiliser un jeton (--rs-*, --on-note, --note-*)');
});
test('les jetons --rs-* utilisés par retro-animation.css sont définis', () => {
  const css = fs.readFileSync(path.join(WEB, 'css', 'retro-animation.css'), 'utf8'), jetons = fs.readFileSync(path.join(WEB, 'suite-tokens.css'), 'utf8');
  const definis = j => new RegExp(`\\s${j}:`).test(jetons) || new RegExp(`\\s${j}:`).test(css);
  const manquants = [...new Set([...css.matchAll(/var\((--rs-[\w-]+)/g)].map(m => m[1]))].filter(j => !definis(j));
  assert.deepEqual(manquants, []);
});

// Paramètres, Support, Sauvegardes, premier lancement et page participant (#115) : socle, formulaires, bandeau, palette et page autonome des participants.
// Les définitions de jetons (--x: valeur) sont exemptes : c'est là que vivent les valeurs.
const sansJetons = css => css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s--[\w-]+:[^;]*;/g, '');
const VALEUR_EN_DUR = /#[0-9a-f]{3,8}\b|rgba?\(|(?:margin|padding|gap|border-radius)[a-z-]*:[^;}]*\b[1-9]\d*px/i;
test('socle, formulaires, harmonisation, bandeau, toasts, palette et page participant n’ont aucune valeur en dur', () => {
  const fichiers = ['socle', 'formulaires-modales', 'harmonisation', 'bandeau', 'presentation-toasts', 'palette'].map(n => path.join(WEB, 'css', n + '.css'));
  fichiers.push(path.join(WEB, 'participant', 'participant.css'));
  for (const f of fichiers) {
    const css = sansJetons(fs.readFileSync(f, 'utf8')).replace(/url\("[^"]*"\)/g, '');   // le chevron des listes est une image
    assert.doesNotMatch(css, VALEUR_EN_DUR, `${path.basename(f)} : valeur en dur`);
  }
});
test('la météo et les fonds de modale sont des jetons de suite-tokens.css', () => {
  const jetons = fs.readFileSync(path.join(WEB, 'suite-tokens.css'), 'utf8');
  for (const j of ['--soleil', '--nuage', '--brouillard', '--orage', '--backdrop-overlay', '--line-faint']) assert.match(jetons, new RegExp(j + ':'), `${j} manquant`);
});

// Mode présentation (#149) : l'échelle passe par un jeton global, plus par une police fixe.
test('l’échelle de présentation est un jeton de suite-tokens.css appliqué au corps en présentation', () => {
  const jetons = fs.readFileSync(path.join(WEB, 'suite-tokens.css'), 'utf8');
  assert.match(jetons, /--echelle-presentation:\s*1;/, 'jeton --echelle-presentation absent (défaut 1)');
  const css = fs.readFileSync(path.join(WEB, 'css', 'presentation-toasts.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.match(css, /body\.presenting\s*\{[^}]*zoom:\s*var\(--echelle-presentation\)/, 'body.presenting doit être zoomé par le jeton');
  assert.doesNotMatch(css, /body\.presenting\s*\{[^}]*font-size:\s*\d+px/, 'police fixe en présentation : passer par le jeton');
});

// Mode présentation épuré (#151) : commandes de pilotage masquées (donc non focalisables) et contraste élevé, par jetons.
test('en présentation, les commandes de pilotage sont masquées et le contraste passe par les jetons', () => {
  const css = fs.readFileSync(path.join(WEB, 'css', 'presentation-toasts.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.match(css, /body\.presenting main :is\([^)]*button[^)]*input[^)]*select[^)]*textarea[^)]*\)[^{]*\{[^}]*display:\s*none\s*!important/, 'commandes du contenu non masquées en présentation');
  assert.match(css, /body\.presenting\s*\{[^}]*--muted:\s*var\(--text\)/, 'texte secondaire non renforcé en présentation');
});

// Accueil, Équipes et Daily (#113) : Accueil, Équipes, Tableau, Objectifs, Impediments et Météo équipe n'ont plus de couleur, d'espacement ni de rayon en dur.
// Les sélecteurs d'attribut sur du style en ligne (ex. [style*="#4a5568"]) ne sont pas des valeurs.
test('Accueil, Équipes, Tableau, Objectifs, Impediments et Météo équipe n’ont aucune couleur, espacement ni rayon en dur', () => {
  const POSITION = /(?<![-\w])(?:top|right|bottom|left):[^;}]*\b[1-9]\d*px/i;
  for (const n of ['accueil', 'equipes', 'objectifs-tableau', 'objectifs-impediments', 'tableau-complements', 'tour-de-table', 'resume']) {
    const css = sansJetons(fs.readFileSync(path.join(WEB, 'css', n + '.css'), 'utf8')).replace(/\[style\*="[^"]*"\]/g, '[style]');
    assert.doesNotMatch(css, VALEUR_EN_DUR, `${n}.css : couleur, espacement ou rayon en dur`);
    assert.doesNotMatch(css, POSITION, `${n}.css : décalage en dur`);
  }
});
test('règle morte supprimée : .obj-key (seul .obj-key-lbl est utilisé)', () => {
  const css = fs.readFileSync(path.join(WEB, 'css', 'objectifs-impediments.css'), 'utf8');
  assert.doesNotMatch(css, /\.obj-key\s*\{/);
});
