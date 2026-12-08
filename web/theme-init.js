'use strict';
// Thème clair/sombre appliqué avant le premier affichage (évite l'éclair de la mauvaise couleur).
// Fichier à part, chargé en tête : la politique de contenu (CSP) interdit tout script écrit dans la page.
try { const t = localStorage.getItem('meteo.theme'); if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t; } catch (e) { /* stockage indisponible */ }
