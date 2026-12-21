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

// Nom d'une équipe : nom d'affichage, sinon nom du board Jira (équipes d'avant l'étiquette).
const teamName = t => String((t && (t.name || t.boardName)) || '').trim() || 'Équipe';
// Étiquette Jira de l'équipe ('' = pas de filtre, comportement d'avant).
const teamLabel = t => String((t && t.label) || '').trim();
// Même étiquette ? La casse ne compte pas.
const sameLabel = (a, b) => !!a && !!b && String(a).toLowerCase() === String(b).toLowerCase();

module.exports = { teamName, teamLabel, sameLabel, WEATHERS, validWeather, gravity, score, newID, stableID };
