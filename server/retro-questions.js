'use strict';
// Pool de questions de l’icebreaker de la rétrospective : questions intégrées (par catégorie), questions
// personnalisées et masquées par équipe (team.retroQuestions), et tirage sans répétition.
// Ce module ne contient que les règles, sans accès disque.
//
//  - Question : { id, text, category }. id = 'q' + 8 caractères du sha1 du texte : stable tant que le texte ne change pas.
//  - Équipe : team.retroQuestions = { custom: [{ id, text, category }], hidden: [id] }.
//  - Historique : les séances gardent { q: id, text, at } pour chaque question posée (voir retro.js).

const crypto = require('node:crypto');
const { InvalidInput } = require('./suivi');

const MAX_LEN = 200;
const bad = msg => new InvalidInput(msg);
const trim = v => String(v ?? '').trim();

const CATEGORIES = [
  { key: 'culture', label: 'Culture générale' },
  { key: 'fun', label: 'Fun' },
  { key: 'humour', label: 'Humour' },
  { key: 'equipe', label: 'Équipe' },
  { key: 'sprint', label: 'Sprint' },
  { key: 'connaitre', label: 'Pour se connaître' },
];

const questionId = text => 'q' + crypto.createHash('sha1').update(trim(text).toLowerCase()).digest('hex').slice(0, 8);

const BUILTIN = {
  culture: [
    'Quelle est la capitale dont le nom change le plus souvent dans vos souvenirs d’école ?',
    'Quel est le plus long fleuve de France, et l’avez-vous déjà vu ?',
    'Quel pays aimeriez-vous visiter en premier si le budget n’était pas un sujet ?',
    'Quelle invention du XXe siècle trouvez-vous la plus sous-estimée ?',
    'Quel métier ancien regrettez-vous de ne plus voir exister ?',
    'Quel est le dernier documentaire qui vous a appris quelque chose ?',
    'Quelle langue aimeriez-vous parler couramment demain matin ?',
    'Quel monument ou lieu historique vous a le plus marqué ?',
    'Quel scientifique ou inventeur aimeriez-vous inviter à déjeuner ?',
    'Quel est le fait le plus surprenant que vous ayez appris cette année ?',
    'Si vous pouviez remonter à une époque pour une journée, laquelle choisiriez-vous ?',
    'Quel est votre livre « culture » préféré, celui qui vous a ouvert l’esprit ?',
    'Quelle règle de grammaire ou d’orthographe vous met encore en difficulté ?',
    'Quel instrument de musique aimeriez-vous maîtriser ?',
    'Quelle est la meilleure invention de l’informatique selon vous ?',
    'Quel est le plus haut sommet que vous ayez déjà gravi, ou rêvez de gravir ?',
    'Quel peintre ou quelle œuvre d’art vous a déjà arrêté net ?',
    'Quel sport olympique regardez-vous avec plaisir sans le pratiquer ?',
    'Quelle figure historique admirez-vous le plus, et pourquoi ?',
    'Quelle est la plus belle ville que vous ayez visitée ?',
    'Quel mot rare ou ancien aimeriez-vous remettre à la mode ?',
    'Quel est le dernier musée ou lieu culturel que vous avez visité ?',
    'Quel animal trouvez-vous le plus fascinant, et pourquoi ?',
    'Quelle découverte scientifique a changé le plus de choses selon vous ?',
    'Quelle expression française aimez-vous particulièrement ?',
  ],
  fun: [
    'Si vous pouviez avoir un super-pouvoir au travail, lequel choisiriez-vous ?',
    'Quel serait votre plat signature si vous ouvriez un restaurant ?',
    'Quelle chanson vous met immédiatement de bonne humeur ?',
    'Si vous pouviez vivre n’importe où pendant un an, où iriez-vous ?',
    'Quel film pourriez-vous regarder cent fois sans vous lasser ?',
    'Quelle série avez-vous recommandée à tout le monde cette année ?',
    'Quel talent caché possédez-vous ?',
    'Quel objet emporteriez-vous sur une île déserte ?',
    'Quel est votre jeu de société ou jeu vidéo préféré ?',
    'Si vous pouviez dîner avec un personnage de fiction, qui serait-ce ?',
    'Quel serait le titre de votre autobiographie ?',
    'Quelle activité vous fait perdre la notion du temps ?',
    'Quel est le meilleur voyage que vous ayez fait ?',
    'Quel animal serait votre animal de compagnie idéal, sans aucune contrainte ?',
    'Quelle est votre pizza ou votre dessert de rêve ?',
    'Si vous gagniez un mois de congés, que feriez-vous ?',
    'Quel est votre plus beau souvenir de vacances ?',
    'Quel est le dernier endroit où vous avez ri aux éclats ?',
    'Quelle application sur votre téléphone ne pourriez-vous pas supprimer ?',
    'Quel est votre moment préféré de la journée ?',
    'Si vous pouviez maîtriser instantanément un sport, lequel choisiriez-vous ?',
    'Quelle est la dernière chose que vous avez appris à faire en dehors du travail ?',
    'Quel personnage de dessin animé vous ressemble le plus ?',
    'Quelle est votre boisson chaude ou froide préférée pour bien démarrer la journée ?',
  ],
  humour: [
    'Si ce sprint était un film, quel serait son titre ?',
    'Quelle excuse la plus créative avez-vous déjà utilisée pour arriver en retard ?',
    'Si votre ordinateur pouvait parler, que dirait-il de vous en ce moment ?',
    'Quel bug resterait légendaire dans l’histoire de l’équipe ?',
    'Quelle réunion aurait pu être un e-mail cette semaine ?',
    'Si le backlog était un animal, lequel serait-il ?',
    'Quel est le nom de variable le plus drôle que vous ayez croisé ?',
    'Quelle phrase entendue en réunion vous a le plus fait sourire ?',
    'Si votre humeur du lundi était une météo, que serait-elle ?',
    'Quel emoji décrit le mieux cette semaine ?',
    'Quelle est la pire idée que vous avez jamais eue et qui a failli marcher ?',
    'Si le daily était une émission de télé, quel serait son nom ?',
    'Quel mot technique utilisez-vous au quotidien qui ferait fuir vos proches ?',
    'Quelle est la phrase la plus culte de l’équipe, celle que tout le monde reconnaît ?',
    'Quel super-héros serait le meilleur Scrum Master ?',
    'Qu’est-ce que vous diriez à votre « vous » du premier jour dans l’équipe ?',
    'Quel est le commentaire de code le plus absurde que vous ayez lu ?',
    'Si l’équipe était un groupe de musique, quel serait son style ?',
    'Quelle serait la bande-son parfaite d’une mise en production ?',
    'Quel mème décrit le mieux ce sprint ?',
    'Quelle est la chose la plus inutile que vous ayez achetée en ligne ?',
    'Si vous deviez inventer un nouveau rituel agile complètement absurde, ce serait quoi ?',
    'Quel serait le slogan officiel de l’équipe ?',
    'Quelle tâche ménagère ressemble le plus à la dette technique ?',
  ],
  equipe: [
    'Qu’est-ce que vous appréciez le plus dans cette équipe ?',
    'Quelle qualité d’un collègue aimeriez-vous avoir ?',
    'Quelle petite attention d’un collègue vous a fait plaisir récemment ?',
    'Quel rituel de l’équipe vous semble le plus utile ?',
    'Quel est le meilleur conseil qu’un collègue vous ait donné ?',
    'Comment pourrions-nous mieux nous soutenir quand la charge est forte ?',
    'Qu’est-ce qui vous donne envie de venir travailler avec cette équipe ?',
    'Quelle est la chose que l’équipe fait mieux que toute autre équipe ?',
    'Quel collègue aimeriez-vous remercier aujourd’hui ?',
    'Quelle règle de fonctionnement de l’équipe feriez-vous évoluer ?',
    'Qu’est-ce qui vous aide à garder votre concentration en équipe ?',
    'Quel moment d’équipe vous a le plus marqué cette année ?',
    'Quelle compétence d’un collègue aimeriez-vous qu’il vous transmette ?',
    'Quelle habitude de communication nous fait gagner du temps ?',
    'Quelle question n’osez-vous jamais poser en réunion ?',
    'Qu’est-ce qui rend un bon pair-programming selon vous ?',
    'Quelle est la meilleure façon de fêter une réussite d’équipe ?',
    'De quoi l’équipe peut-elle être fière en ce moment ?',
    'Quel conseil donneriez-vous à un nouvel arrivant dans l’équipe ?',
    'Qu’est-ce qui vous aide à dire « non » ou « je ne sais pas » en équipe ?',
    'Comment aimez-vous recevoir un retour de la part de vos collègues ?',
    'Quelle règle d’or de la collaboration voudriez-vous voir respectée par tous ?',
    'Quel moment de la semaine est le plus précieux pour l’équipe ?',
    'Que pourrait-on faire pour mieux célébrer les petites victoires ?',
  ],
  sprint: [
    'Quel est le meilleur moment du sprint ?',
    'Quelle petite victoire n’a pas été assez fêtée ?',
    'Un mot pour résumer ce sprint ?',
    'Si ce sprint était une météo, laquelle serait-ce ?',
    'Qu’avez-vous appris de nouveau ces deux dernières semaines ?',
    'Quelle a été la plus grande surprise de ce sprint ?',
    'Quel moment du sprint vous a donné le plus d’énergie ?',
    'Quel ticket vous a le plus occupé l’esprit ?',
    'Qu’est-ce qui vous a le plus ralenti pendant ce sprint ?',
    'Si vous pouviez rejouer un moment de ce sprint, lequel serait-ce ?',
    'Quelle décision de ce sprint referiez-vous les yeux fermés ?',
    'Quel problème avons-nous résolu avec le plus d’élégance ?',
    'Quelle collaboration a le mieux fonctionné pendant ce sprint ?',
    'Qu’avez-vous fait pour la première fois pendant ce sprint ?',
    'Quelle aide auriez-vous aimé recevoir plus tôt dans le sprint ?',
    'Sur une échelle de 1 à 5, quelle énergie aviez-vous cette semaine ?',
    'Quelle est la chose dont vous êtes le plus fier dans ce sprint ?',
    'Quel moment de ce sprint aurait mérité une photo souvenir ?',
    'Quel a été le moment le plus tendu, et comment l’avons-nous traversé ?',
    'Qu’est-ce qui vous a surpris dans la façon dont l’équipe a réagi ?',
    'Quelle petite amélioration a fait la plus grande différence ?',
    'Quelle chose avez-vous remise à plus tard et qui vous trotte encore dans la tête ?',
    'Quel conseil donneriez-vous à l’équipe pour le prochain sprint ?',
    'Quel objectif du prochain sprint vous enthousiasme le plus ?',
  ],
  connaitre: [
    'Quel est votre petit plaisir du quotidien ?',
    'Quel trajet ou quel moyen de transport préférez-vous pour venir travailler ?',
    'Quel est le premier métier dont vous avez rêvé enfant ?',
    'Quelle est la dernière chose qui vous a fait sourire ?',
    'Quel est votre rituel du matin ?',
    'Quel type de musique écoutez-vous pour vous concentrer ?',
    'Quelle est votre saison préférée, et pourquoi ?',
    'Qu’est-ce qui vous détend le plus après une journée chargée ?',
    'Quel est votre souvenir d’école préféré ?',
    'Quel est le meilleur repas que vous ayez mangé cette année ?',
    'Quelle est la dernière chose que vous avez apprise et dont vous êtes content ?',
    'Quel endroit vous donne le plus de sérénité ?',
    'Quelle habitude aimeriez-vous adopter cette année ?',
    'Quel est votre rapport au café, au thé ou à la boisson de votre choix ?',
  ],
};

const POOL = CATEGORIES.flatMap(c => BUILTIN[c.key].map(text => ({ id: questionId(text), text, category: c.key })));

const store = team => (team.retroQuestions = team.retroQuestions || { custom: [], hidden: [] });

function allQuestions(team) {
  const rq = (team && team.retroQuestions) || { custom: [], hidden: [] };
  const hidden = new Set(rq.hidden || []);
  return [...POOL.map(q => ({ ...q, custom: false })), ...(rq.custom || []).map(q => ({ ...q, custom: true }))]
    .map(q => ({ ...q, hidden: hidden.has(q.id) }));
}

function addCustom(team, body) {
  const text = trim(body && body.text);
  if (!text) throw bad('Écrivez la question.');
  if (text.length > MAX_LEN) throw bad(`Une question fait au plus ${MAX_LEN} caractères.`);
  const category = trim(body.category);
  if (!CATEGORIES.some(c => c.key === category)) throw bad('Catégorie de question inconnue.');
  const id = questionId(text);
  if (allQuestions(team).some(q => q.id === id)) throw bad('Cette question existe déjà.');
  const q = { id, text, category };
  store(team).custom.push(q);
  return q;
}

function setHidden(team, id, hidden) {
  if (!allQuestions(team).some(q => q.id === id)) throw bad('Question inconnue.');
  const rq = store(team), set = new Set(rq.hidden);
  if (hidden) set.add(id); else set.delete(id);
  rq.hidden = [...set];
}

function removeCustom(team, id) {
  const rq = store(team);
  const n = rq.custom.length;
  rq.custom = rq.custom.filter(q => q.id !== id);
  if (rq.custom.length === n) return false;
  rq.hidden = rq.hidden.filter(h => h !== id);
  return true;
}

function recentAskedIds(sessions, limit = 5) {
  const ids = new Set();
  [...(sessions || [])].filter(s => (s.asked || []).length).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)).slice(0, limit)
    .forEach(s => (s.asked || []).forEach(a => ids.add(a.q)));
  return ids;
}

function pickQuestion({ questions, categories, recent, rng = Math.random }) {
  const cats = categories && categories.length ? categories : null;
  const eligible = questions.filter(q => !q.hidden && (!cats || cats.includes(q.category)));
  if (!eligible.length) return null;
  const fresh = eligible.filter(q => !(recent && recent.has(q.id)));
  const from = fresh.length ? fresh : eligible;
  const q = from[Math.min(from.length - 1, Math.floor(rng() * from.length))];
  return { question: { id: q.id, text: q.text, category: q.category }, exhausted: !fresh.length };
}

module.exports = { CATEGORIES, POOL, questionId, allQuestions, addCustom, setHidden, removeCustom, recentAskedIds, pickQuestion };
