'use strict';
// Catalogue des ateliers (formats) de la rétrospective et fil conducteur qui les entoure.
// Un format décrit surtout sa collecte (colonnes, consigne, durée, décor). Le support suit le format : colonnes de post-its quand elles
// s'y prêtent (Start/Stop/Continue, Mad/Sad/Glad, 4L, Lean Coffee…), sinon décor illustré où chaque colonne a sa zone (voilier, étoile de mer, SWOT…) ; buildFlow() ajoute autour l'ouverture
// (cadrage, check-in, ice-breaker, actions précédentes, chiffres du sprint), les diapos de données propres au format
// (`lead`), la décision des actions et la clôture. Ce module ne contient que des données et des règles pures.
//
//  - Format : { id, name, category: 'classique' | 'creatif' | 'donnees', description, tags, theme, collect, lead }
//    tags : 'ressentis' | 'serein' | 'donnees' | 'probleme' | 'creatif' (servent à la suggestion automatique).
//    collect : { kind: 'postits' | 'board', title, text, minutes, columns: [{ label, emoji, color }], scene?, vote }.
//    lead : diapos de données (clés de SLIDES dans retro.js) placées avant la collecte.

const c = (label, emoji, color) => ({ label, emoji, color });
const posts = (title, text, minutes, columns, vote = true) => ({ kind: 'postits', title, text, minutes, columns, vote });
const board = (title, text, minutes, scene, columns) => ({ kind: 'board', title, text, minutes, scene, columns, vote: true });
// Collecte sur un décor illustré : une zone par colonne (décors et zones dans web/retro-scenes.js), à l'ordre des colonnes.
const scn = (scene, title, text, minutes, columns, vote = true) => ({ kind: 'board', title, text, minutes, scene, columns, vote });
const fmt = (id, name, category, tags, theme, description, collect, lead = []) => ({ id, name, category, description, tags, theme, collect, lead });

const FORMATS = [
  // --- Classiques
  fmt('builtin-ssc', 'Start / Stop / Continue', 'classique', ['serein'], 'sobre', 'Le classique : ce qu’on commence, arrête et continue.',
    posts('Collecte', 'Chacun écrit ses post-its : qu’est-ce qu’on devrait commencer, arrêter, continuer ?', 10,
      [c('Start', '🟢', 'green'), c('Stop', '🔴', 'red'), c('Continue', '🔵', 'blue')])),
  fmt('builtin-msg', 'Mad / Sad / Glad', 'classique', ['ressentis'], 'sobre', 'Pour dire ce qu’on a ressenti pendant le sprint.',
    posts('Collecte', 'Qu’est-ce qui vous a énervé, attristé, réjoui ?', 10,
      [c('Mad', '😠', 'red'), c('Sad', '😢', 'blue'), c('Glad', '😀', 'yellow')])),
  fmt('builtin-4l', '4L', 'classique', ['serein', 'ressentis'], 'sobre', 'Liked, Learned, Lacked, Longed for.',
    posts('Collecte', 'Qu’avez-vous aimé, appris, manqué, désiré ?', 10,
      [c('Liked', '❤️', 'pink'), c('Learned', '💡', 'yellow'), c('Lacked', '🕳️', 'purple'), c('Longed for', '✨', 'teal')])),
  fmt('starfish', 'Étoile de mer', 'classique', ['serein'], 'sobre', 'Cinq directions : continuer, faire moins, faire plus, arrêter, commencer.',
    scn('etoile', 'Collecte', 'Pour chaque direction, qu’est-ce que l’équipe devrait faire ?', 12,
      [c('Continuer', '🟢', 'green'), c('Faire moins', '➖', 'yellow'), c('Faire plus', '➕', 'blue'), c('Arrêter', '🛑', 'red'), c('Commencer', '🚀', 'purple')])),
  fmt('plus-delta', 'Plus / Delta', 'classique', ['serein'], 'sobre', 'Le plus simple : ce qui est bien à garder, ce qu’on veut changer.',
    posts('Collecte', 'Qu’est-ce qui a bien marché (plus) ? Qu’est-ce qu’on changerait (delta) ?', 8,
      [c('Plus', '➕', 'green'), c('Delta', '🔺', 'orange')])),
  fmt('kdai', 'Keep / Drop / Add / Improve', 'classique', ['serein'], 'sobre', 'Garder, abandonner, ajouter, améliorer : quatre verbes pour agir.',
    posts('Collecte', 'Qu’est-ce qu’on garde, abandonne, ajoute, améliore ?', 12,
      [c('Keep', '🟢', 'green'), c('Drop', '🗑️', 'red'), c('Add', '➕', 'blue'), c('Improve', '🔧', 'orange')])),
  fmt('www', 'Ce qui a marché, pas marché, à essayer', 'classique', ['serein', 'probleme'], 'sobre', 'Un bilan direct, qui débouche sur des expériences à tenter.',
    posts('Collecte', 'Qu’est-ce qui a marché ? Pas marché ? Qu’aimeriez-vous essayer au prochain sprint ?', 10,
      [c('A marché', '✅', 'green'), c('N’a pas marché', '❌', 'red'), c('À essayer', '🧪', 'blue')])),
  fmt('rose-bud-thorn', 'Rose / Bourgeon / Épine', 'classique', ['ressentis'], 'sobre', 'Ce qui a fleuri, ce qui promet, ce qui pique.',
    scn('rose', 'Collecte', 'Quelle est votre rose (réussite), votre bourgeon (promesse), votre épine (difficulté) ?', 10,
      [c('Rose', '🌹', 'pink'), c('Bourgeon', '🌱', 'green'), c('Épine', '🌵', 'orange')])),
  fmt('lean-coffee', 'Lean Coffee', 'classique', ['serein', 'probleme'], 'sobre', 'L’équipe propose des sujets, vote, et on discute dans l’ordre des votes.',
    posts('Sujets à discuter', 'Proposez des sujets, votez, puis on discute dans l’ordre des votes (quelques minutes chacun).', 20,
      [c('À discuter', '💬', 'blue'), c('En discussion', '☕', 'orange'), c('Terminé', '✅', 'green')])),
  fmt('swot', 'Forces / Faiblesses / Opportunités / Menaces', 'classique', ['probleme'], 'sobre', 'Un regard d’ensemble sur l’équipe, utile pour prendre du recul.',
    scn('swot', 'Collecte', 'Quelles sont nos forces, faiblesses, les opportunités et les menaces ?', 12,
      [c('Forces', '💪', 'green'), c('Faiblesses', '🧱', 'orange'), c('Opportunités', '🌟', 'blue'), c('Menaces', '⚠️', 'red')])),

  // --- Créatifs
  fmt('builtin-voilier', 'Voilier', 'creatif', ['ressentis', 'probleme', 'creatif'], 'sobre', 'Le vent nous pousse, les ancres nous freinent, les rochers nous menacent.',
    scn('voilier', 'Collecte', 'Qu’est-ce qui nous fait avancer ? Qu’est-ce qui nous freine ? Quels risques voyez-vous devant ?', 12,
      [c('Vent', '🌬️', 'teal'), c('Ancres', '⚓', 'blue'), c('Rochers', '🪨', 'orange')])),
  fmt('builtin-route', 'La route du sprint', 'creatif', ['serein', 'creatif'], 'sobre', 'On place les post-its sur la route : ce qui nous a fait avancer, les obstacles, les idées.',
    board('La route du sprint', 'Placez vos post-its sur la route, du départ à l’arrivée.', 12, 'route',
      [c('Ce qui a fait avancer', '🚀', 'green'), c('Obstacles', '🚧', 'red'), c('Idées', '💡', 'yellow')])),
  fmt('builtin-montagne', 'L’ascension', 'creatif', ['serein', 'creatif'], 'sobre', 'Le sommet à atteindre, ce qui nous a aidés, ce qui nous a ralentis.',
    board('L’ascension', 'Placez vos post-its sur la montagne : où en est-on, qu’est-ce qui nous porte, qu’est-ce qui nous ralentit ?', 12, 'montagne',
      [c('Ce qui nous porte', '🧗', 'blue'), c('Ce qui nous ralentit', '🪨', 'orange'), c('Pour le sommet', '🚩', 'purple')])),
  fmt('montgolfiere', 'Montgolfière', 'creatif', ['creatif', 'probleme'], 'sobre', 'L’air chaud qui nous fait monter, le lest qui nous retient, le ciel visé.',
    scn('montgolfiere', 'Collecte', 'Qu’est-ce qui nous fait monter ? Qu’est-ce qui nous retient ? Où voulons-nous aller ?', 12,
      [c('Air chaud', '🎈', 'green'), c('Lest', '🪨', 'red'), c('Le ciel visé', '☁️', 'blue')])),
  fmt('speedboat', 'Speedboat', 'creatif', ['creatif', 'probleme'], 'sobre', 'Le moteur, les ancres, les rochers et l’île à atteindre.',
    scn('speedboat', 'Collecte', 'Qu’est-ce qui nous propulse ? Qu’est-ce qui nous freine ? Quels écueils ? Quelle est notre destination ?', 12,
      [c('Moteur', '🚤', 'green'), c('Ancres', '⚓', 'red'), c('Rochers', '🪨', 'orange'), c('Destination', '🏝️', 'blue')])),
  fmt('cochons', 'Les trois petits cochons', 'creatif', ['creatif', 'probleme'], 'sobre', 'Qu’est-ce qui était fragile comme la paille, correct comme le bois, solide comme la brique ?',
    scn('cochons', 'Collecte', 'Classez ce que nous avons construit : paille (fragile), bois (correct), brique (solide).', 12,
      [c('Paille', '🌾', 'yellow'), c('Bois', '🪵', 'orange'), c('Brique', '🧱', 'red')])),
  fmt('journal', 'Titre de journal', 'creatif', ['creatif', 'ressentis'], 'sobre', 'Le sprint en une du journal : titre, bonnes et mauvaises nouvelles.',
    scn('journal', 'Collecte', 'Quelle serait la une du journal sur ce sprint ? Quelles bonnes et mauvaises nouvelles ?', 12,
      [c('À la une', '📰', 'blue'), c('Bonnes nouvelles', '🌞', 'green'), c('Mauvaises nouvelles', '🌧️', 'red'), c('Courrier des lecteurs', '✉️', 'purple')])),
  fmt('film', 'Le film du sprint', 'creatif', ['creatif', 'ressentis'], 'sobre', 'Genre, scène culte, rôles, suite : racontez le sprint comme un film.',
    scn('film', 'Collecte', 'Si ce sprint était un film : son genre, sa scène culte, le rôle de chacun, la suite à écrire ?', 12,
      [c('Genre', '🎬', 'purple'), c('Scène culte', '⭐', 'yellow'), c('Les rôles', '🎭', 'pink'), c('La suite', '📽️', 'blue')])),
  fmt('chapeaux', 'Les six chapeaux', 'creatif', ['creatif', 'ressentis'], 'sobre', 'Six façons de regarder le sprint : faits, ressentis, risques, bénéfices, idées, méthode.',
    scn('chapeaux', 'Collecte', 'Mettez chaque chapeau à tour de rôle : faits, ressentis, risques, bénéfices, idées, méthode.', 15,
      [c('Faits', '🤍', 'blue'), c('Ressentis', '❤️', 'red'), c('Risques', '🖤', 'purple'), c('Bénéfices', '💛', 'yellow'), c('Idées', '💚', 'green'), c('Méthode', '💙', 'teal')])),
  fmt('gratitude', 'Gratitude', 'creatif', ['ressentis', 'serein', 'creatif'], 'sobre', 'Remercier, partager ses fiertés, offrir un cadeau à l’équipe.',
    posts('Collecte', 'À qui dire merci ? De quoi êtes-vous fier ? Quel cadeau feriez-vous à l’équipe ?', 10,
      [c('Merci à…', '🙏', 'pink'), c('Fierté', '🏅', 'yellow'), c('Cadeau pour l’équipe', '🎁', 'green')])),
  fmt('appreciative', 'Enquête appréciative', 'creatif', ['serein', 'creatif'], 'sobre', 'Partir de ce qui marche : le meilleur de nous, ce qui l’a rendu possible, le rêve, les premiers pas.',
    posts('Collecte', 'Racontez un moment où l’équipe était à son meilleur, ce qui l’a permis, et comment le refaire.', 12,
      [c('Le meilleur de nous', '🌟', 'yellow'), c('Ce qui l’a permis', '🔑', 'blue'), c('Le rêve', '✨', 'purple'), c('Premiers pas', '👣', 'green')])),

  // --- Données du sprint
  fmt('builtin-meteo', 'Météo', 'donnees', ['ressentis', 'donnees'], 'sobre', 'Au diapason de Halo : soleil, nuages, orages.',
    scn('meteo', 'Collecte', 'Qu’est-ce qui nous a fait du bien, qui a fait de l’ombre, qui a fait de l’orage ?', 10,
      [c('Soleil', '☀️', 'yellow'), c('Nuages', '☁️', 'blue'), c('Orages', '⛈️', 'purple')]), ['trend', 'journeys']),
  fmt('data-first', 'Rétro orientée données', 'donnees', ['donnees', 'probleme'], 'sobre', 'On regarde d’abord les faits du sprint, puis on cherche ce qu’ils nous disent.',
    posts('Collecte', 'Quels faits vous marquent ? Pourquoi, à votre avis ? Qu’en tire-t-on ?', 12,
      [c('Faits marquants', '📌', 'blue'), c('Pourquoi ?', '🔍', 'purple'), c('Ce qu’on en tire', '💡', 'green')]), ['goal', 'trend', 'unfinished']),
  fmt('timeline', 'Ligne de temps du sprint', 'donnees', ['donnees', 'ressentis'], 'sobre', 'Revivre le sprint du début à la fin pour repérer les moments clés.',
    scn('frise', 'Collecte', 'Quels moments ont marqué le début, le milieu, la fin du sprint ?', 12,
      [c('Début', '🟢', 'green'), c('Milieu', '🟡', 'yellow'), c('Fin', '🔴', 'red')], false), ['trend']),
  fmt('five-whys', 'Cinq pourquoi', 'donnees', ['probleme', 'donnees'], 'sobre', 'Remonter à la cause racine d’un problème en demandant « pourquoi ? » cinq fois.',
    scn('pourquoi', 'Collecte', 'Choisissez un problème, puis demandez « pourquoi ? » jusqu’à la cause racine, et proposez des contre-mesures.', 15,
      [c('Le problème', '🎯', 'red'), c('Pourquoi ?', '❓', 'orange'), c('Cause racine', '🌳', 'purple'), c('Contre-mesure', '🛠️', 'green')]), ['unfinished']),
  fmt('impediments-focus', 'Obstacles d’abord', 'donnees', ['donnees', 'probleme'], 'sobre', 'On part des impediments et des tickets non terminés pour débloquer.',
    posts('Collecte', 'Qu’est-ce qui nous a bloqués ? Qu’est-ce qui nous a aidés ? Qu’est-ce qu’il faut débloquer ?', 12,
      [c('Bloqués', '🚧', 'red'), c('Ce qui a aidé', '🤝', 'green'), c('À débloquer', '🔓', 'blue')]), ['impediments', 'unfinished']),
  fmt('health-check', 'Health check de l’équipe', 'donnees', ['donnees', 'ressentis'], 'sobre', 'Faire le point sur la santé de l’équipe : au vert, à surveiller, au rouge.',
    scn('feux', 'Collecte', 'Qu’est-ce qui va bien (vert), qu’il faut surveiller (orange), qui ne va pas (rouge) ?', 10,
      [c('Au vert', '🟢', 'green'), c('À surveiller', '🟠', 'orange'), c('Au rouge', '🔴', 'red')]), ['trend']),
];

const LEAD_STEPS = {
  goal: { title: 'L’objectif du sprint', icon: '🎯' },
  trend: { title: 'La météo de l’équipe', icon: '🌦️' },
  journeys: { title: 'Sujets passés par le brouillard ou l’orage', icon: '⛈️' },
  unfinished: { title: 'Tickets non terminés', icon: '📋' },
  impediments: { title: 'Impediments', icon: '🚧' },
};
const dataStep = (slide, title, text, minutes, icon) => ({ kind: 'data', slide, title, text, minutes, icon });

// Fil conducteur complet (étapes brutes, à valider avec cleanSteps) d'un format.
function buildFlow(format) {
  const col = x => ({ ...x }), collectId = require('node:crypto').randomBytes(8).toString('hex');
  return [
    { kind: 'text', title: 'Bienvenue', minutes: 3, icon: '👋',
      text: 'Rappel du cadre : on parle de ce qui s’est passé, pas des personnes. Ce qui est dit ici reste ici.' },
    { kind: 'checkin', title: 'Check-in météo', minutes: 3, icon: '🌦️',
      text: 'Chacun donne sa météo du moment, sans discours : un geste, pas un exposé.' },
    { kind: 'draw', draw: 'icebreaker', title: 'Brise-glace', minutes: 4, icon: '🎲', categories: [], seconds: 30,
      text: 'Une question pour libérer la parole : chacun répond en quelques mots.' },
    dataStep('lastActions', 'Les actions de la dernière rétro', 'Qu’est-ce qui a été fait, qu’est-ce qui ne l’a pas été, et pourquoi ?', 5, '✅'),
    dataStep('stats', 'Le sprint en chiffres', 'Analysons ces chiffres et que nous disent-ils sur ce sprint ?', 4, '📊'),
    ...(format.lead || []).map(k => dataStep(k, LEAD_STEPS[k].title, 'Regardons ces éléments ensemble : qu’est-ce qui vous frappe ?', 4, LEAD_STEPS[k].icon)),
    { ...format.collect, id: collectId, columns: format.collect.columns.map(col), icon: format.collect.kind === 'board' ? '🗺️' : '📝' },
    { kind: 'vote', source: collectId, title: 'Vote', minutes: 5, icon: '🗳️',
      text: 'Chacun répartit ses voix sur les post-its qui comptent le plus pour lui.' },
    { kind: 'actions', title: 'Décider des actions', minutes: 10, icon: '🎯',
      text: 'Retenez peu d’actions, concrètes, avec un responsable et une échéance.' },
    { kind: 'roti', title: 'ROTI', minutes: 3, icon: '📈',
      text: 'Cette rétro valait-elle le temps passé ? 1 = temps perdu · 5 = à refaire tel quel.' },
    { kind: 'summary', title: 'Clôture et résumé', minutes: 3, icon: '🎉',
      text: 'Un mot chacun sur cette rétro, puis relisez ensemble ce qui a été décidé.' },
  ];
}

// Usage de chaque format par l'équipe, déduit des séances (une séance enregistre le nom du format d'origine) :
// { idFormat: { sprintId, sprintName, count, lastAt } } ; un format jamais utilisé est absent.
function formatUsage(sessions, formats = FORMATS) {
  const out = {};
  for (const s of sessions || []) {
    const f = formats.find(x => x.name === s.templateName);
    if (!f) continue;
    const u = out[f.id];
    if (!u) out[f.id] = { sprintId: s.sprintId, sprintName: s.sprintName, count: 1, lastAt: s.createdAt };
    else {
      u.count++;
      if (s.createdAt > u.lastAt) Object.assign(u, { sprintId: s.sprintId, sprintName: s.sprintName, lastAt: s.createdAt });
    }
  }
  return out;
}

// Atelier conseillé selon le sprint, avec la raison en une phrase. signals : { hasData, stormDays (photos où la météo moyenne
// de l'équipe est brouillard ou orage), openImpediments, goalMissed (true | false | null si inconnu) }.
function suggestFormat({ signals, formats = FORMATS, usage = {} }) {
  if (!signals || !signals.hasData) return null;
  const { stormDays = 0, openImpediments = 0, goalMissed } = signals;
  let tag, reason;
  if (stormDays >= 2 || openImpediments >= 2) {
    tag = 'ressentis';
    const parts = [];
    if (stormDays) parts.push(`${stormDays} jour${stormDays > 1 ? 's' : ''} d’orage ou de brouillard`);
    if (openImpediments) parts.push(`${openImpediments} impediment${openImpediments > 1 ? 's' : ''} ouvert${openImpediments > 1 ? 's' : ''}`);
    reason = `${parts.join(' et ')} : un format centré sur les ressentis aide à les exprimer.`;
  } else if (goalMissed === true) {
    tag = 'donnees';
    reason = 'L’objectif du sprint n’a pas été atteint : partez des données.';
  } else {
    tag = 'serein';
    reason = 'Sprint plutôt serein : un format simple pour décider de peu d’actions.';
  }
  const candidates = formats.filter(f => f.tags.includes(tag));
  if (!candidates.length) return null;
  const rank = f => (usage[f.id] ? usage[f.id].lastAt : '');   // '' (jamais utilisé) passe avant toute date
  const best = candidates.reduce((a, b) => (rank(b) < rank(a) ? b : a));
  return { formatId: best.id, tag, reason };
}

module.exports = { FORMATS, buildFlow, LEAD_STEPS, formatUsage, suggestFormat };
