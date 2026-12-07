'use strict';
// Règles volontairement légères : les erreurs probables (variables inconnues ou inutilisées, code mort…), pas le style.
// Le dossier lint/ ne sert qu'à installer ESLint : les chemins ci-dessous partent de la racine du dépôt (eslint est lancé depuis la racine avec --config).

const js = require('@eslint/js');
const globals = require('globals');

const configs = [
  { ignores: ['**/node_modules/**', 'dist/**', 'web/vendor/**', 'node/**', 'meteo-equipe-donnees/**'] },
  js.configs.recommended,
  {
    rules: {
      'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none' }],
      'no-empty': ['error', { allowEmptyCatch: true }],
      'no-redeclare': ['error', { builtinGlobals: false }],
      // « let x = valeur par défaut; try { x = … } catch … » est un usage voulu dans le code.
      'no-useless-assignment': 'off',
    },
  },
  {
    files: ['server/**/*.js', 'e2e/**/*.js', 'lint/**/*.js'],
    languageOptions: { sourceType: 'commonjs', globals: { ...globals.node } },
  },
  {
    // Le parcours exécute aussi du code dans la page (evaluate, waitForFunction).
    files: ['e2e/**/*.js'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
  {
    // Scripts classiques chargés l'un après l'autre par index.html : ils partagent leurs fonctions de premier niveau.
    files: ['web/**/*.js'],
    languageOptions: { sourceType: 'script', globals: { ...globals.browser } },
    rules: { 'no-undef': 'off', 'no-unused-vars': ['error', { vars: 'local', args: 'none', caughtErrors: 'none' }] },
  },
];

module.exports = configs;
