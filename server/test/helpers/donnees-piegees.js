'use strict';
// Données piégées réutilisables : une saisie ou une donnée Jira hostile.
// Si elle est insérée sans échappement, elle crée un élément <img data-piege> (visible dans le DOM, que ce soit dans du texte
// ou après une sortie d'attribut) et exécute window.__xss = 1 par son gestionnaire onerror.
const CHARGE = '"\'><img data-piege src=x onerror=window.__xss=1>';   // courte : certains champs sont limités à 60 caractères
const piege = (libelle = '') => `${libelle}${CHARGE}`;
// Variante sans guillemet de tête, pour une insertion directe dans du texte.
const piegeTexte = (libelle = '') => `${libelle}<img data-piege src=x onerror=window.__xss=1><b>gras</b>`;
module.exports = { CHARGE, piege, piegeTexte };
