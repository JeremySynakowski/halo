'use strict';
// Météo d'équipe et identifiants : valeurs de météo, barème, identifiants.

const crypto = require('node:crypto');

// Valeurs de météo, de la plus grave à la meilleure.
const WEATHERS = ['orage', 'brouillard', 'nuage', 'soleil'];

const validWeather = w => WEATHERS.includes(w);

const gravity = w => (WEATHERS.includes(w) ? WEATHERS.indexOf(w) : 3); // 0 = orage … 3 = soleil

const score = w => gravity(w) + 1; // barème de la météo moyenne : Soleil = 4 … Orage = 1

const newID = () => crypto.randomBytes(8).toString('hex');

// Identifiant calculé (même forme qu'un identifiant aléatoire) : deux postes qui importent le même ticket Jira ou le même
// objectif de sprint produisent le même identifiant, ce qui évite les doublons à la synchronisation entre postes.
const stableID = (...parts) => crypto.createHash('sha1').update(parts.join('\u0001')).digest('hex').slice(0, 16);

module.exports = { WEATHERS, validWeather, gravity, score, newID, stableID };
