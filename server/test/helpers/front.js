'use strict';
// Contexte de chargement du front : exécute des fichiers de web/ dans un contexte Node isolé (module vm), sans DOM ni navigateur.
// Seam des tests du front : scripts → fonctions exposées. Les `const` / `function` de premier niveau des scripts classiques
// vivent dans la portée globale du contexte : `front.expose('nom')` les lit.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const WEB = path.resolve(__dirname, '..', '..', '..', 'web');

function chargerFront(fichiers, globaux = {}) {
  const ctx = vm.createContext({
    // Juste ce que le socle touche au chargement (applyTheme) ; aucun rendu n'est testé ici.
    document: { documentElement: { dataset: {} } },
    localStorage: { getItem: () => null, setItem: () => {} },
    ...globaux, // état fourni par app.js (ex. `S`), absent des fichiers chargés
  });
  // Comme index.html : le texte partagé (esc, br) est chargé avant tout le reste.
  for (const f of ['partage/texte.js', ...fichiers]) vm.runInContext(fs.readFileSync(path.join(WEB, f), 'utf8'), ctx, { filename: f });
  return {
    expose: (...noms) => vm.runInContext(`({ ${noms.join(', ')} })`, ctx),
  };
}

// Les tableaux et objets créés dans le contexte vm ont d'autres prototypes : on les copie pour deepEqual.
const plat = v => JSON.parse(JSON.stringify(v));

module.exports = { WEB, chargerFront, plat };
