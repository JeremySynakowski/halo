'use strict';
// Séance ouverte aux participants : état partagé (étape suivie, révélation, vote), arrivée et présence des participants.
// Tout est stocké dans la séance (`s.live`), donc dans donnees.json. Règles pures, sans accès disque.
//  Live = { open, code, stepId, revealed {stepId: true}, voteOpen {stepId: true},
//           participants {pid: {name, lastSeen}}, owners {noteId: pid}, votes {pid: {noteId: n}}, authors {memberId: {pid, at}} (météo du matin : qui a saisi quoi) }
// L'auteur d'un post-it et le votant de chaque voix y sont gardés (limite de voix, retrait) mais jamais affichés (anonymat d'affichage).

const crypto = require('node:crypto');
const L = require('./logic');

const MAX_PARTICIPANTS = 50;
const ONLINE_MS = 15000;
const NAME_MAX = 60;

class LiveError extends Error {
  constructor(status, message, extra = {}) { super(message); this.status = status; Object.assign(this, extra); }
}
const bad = (m, x) => new LiveError(400, m, x);
const conflict = (m, x) => new LiveError(409, m, x);
const trim = v => String(v ?? '').trim();

function ensureLive(s) {
  const l = s.live = s.live || {};
  l.open = !!l.open; l.code = l.code || ''; l.stepId = l.stepId || '';
  for (const k of ['revealed', 'voteOpen', 'participants', 'owners', 'votes', 'shown', 'authors']) l[k] = l[k] || {};
  return l;
}

function openLive(s) {
  const l = ensureLive(s);
  l.code = crypto.randomBytes(16).toString('base64url');
  l.open = true;
  for (const p of Object.values(l.participants)) p.free = true;   // nouveau lien : tout le monde revient, chacun reprend son prénom
  return l.code;
}

// Le Scrum Master libère un prénom : le prochain poste qui le choisit en prend possession (et retrouve ses données).
function releaseParticipant(s, name) {
  const l = ensureLive(s), pid = Object.keys(l.participants).find(k => norm(l.participants[k].name) === norm(name));
  if (!pid) throw new LiveError(404, 'Participant introuvable.');
  l.participants[pid].free = true;
}

function closeLive(s) {
  const l = ensureLive(s);
  l.open = false; l.code = ''; l.voteOpen = {};
}

// shown : ce que le SM a tiré au sort sur cette étape (question ou membre), montré aussi aux participants.
function setLiveStep(s, stepId, shown) {
  if (!s.steps.some(x => x.id === stepId)) throw bad('Étape inconnue.');
  const l = ensureLive(s);
  l.stepId = stepId;
  if (shown && typeof shown === 'object') l.shown[stepId] = { q: trim(shown.q).slice(0, 300), who: trim(shown.who).slice(0, NAME_MAX) };
}

function collectStep(s, stepId) {
  const st = s.steps.find(x => x.id === stepId);
  if (!st || (st.kind !== 'postits' && st.kind !== 'board')) throw bad('Cette étape ne collecte pas de post-its.');
  return st;
}
function setRevealed(s, stepId, revealed) {
  collectStep(s, stepId);
  const l = ensureLive(s);
  if (revealed) l.revealed[stepId] = true; else delete l.revealed[stepId];
}
function setVoteOpen(s, stepId, open) {
  collectStep(s, stepId);
  const l = ensureLive(s);
  if (open) l.voteOpen[stepId] = true; else delete l.voteOpen[stepId];
}

const norm = v => trim(v).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
function distance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
const similarNames = (name, names) => { const n = norm(name); return names.filter(x => { const y = norm(x); return y !== n && (distance(n, y) <= 1 || y.includes(n) || n.includes(y)); }); };

// Un jeton valide est exactement ce que `joinParticipant` a fabriqué : 22 caractères base64url ET clé propre de l'objet.
// (Un identifiant venu du réseau comme « constructor » ou « __proto__ » ne doit jamais être pris pour un participant.)
const TOKEN_RE = /^[A-Za-z0-9_-]{22}$/;
function isParticipant(live, pid) {
  return typeof pid === 'string' && TOKEN_RE.test(pid) && Object.hasOwn(live.participants, pid);
}
function isOnline(live, pid, now = L.nowISO()) {
  return isParticipant(live, pid) && Date.parse(now) - Date.parse(live.participants[pid].lastSeen) < ONLINE_MS;
}
function touch(s, pid, now = L.nowISO()) {
  const l = ensureLive(s);
  if (isParticipant(l, pid)) l.participants[pid].lastSeen = now;
}

// Arrivée : choix d'un membre actif de l'équipe ; `add` crée un nouveau membre (avec avertissement sur les noms proches, sauf `force`).
function joinParticipant(s, team, body, now = L.nowISO()) {
  const l = ensureLive(s);
  const wanted = trim(body.name).slice(0, NAME_MAX);
  if (!wanted) throw bad('Indiquez votre prénom.');
  team.members = team.members || [];
  const active = team.members.filter(m => m.active !== false);
  let member = active.find(m => norm(m.name) === norm(wanted)), added = false;
  if (!member) {
    if (!body.add) throw bad('Ce prénom ne fait pas partie de l’équipe.');
    const near = similarNames(wanted, active.map(m => m.name));
    if (near.length && !body.force) throw conflict('Un prénom proche existe déjà.', { similar: near });
    if (team.members.some(m => norm(m.name) === norm(wanted))) throw bad('Ce prénom existe déjà dans l’équipe (membre désactivé).');
    member = { id: L.newID(), name: wanted, active: true };
    team.members.push(member); added = true;
  }
  // Un prénom = un poste = un jeton pour toute la séance : son poste le retrouve (voix, post-its, saisie du matin conservés). Un autre poste qui
  // choisit le même prénom est refusé, même hors ligne : sinon n'importe qui reprendrait la place d'un collègue et relirait ses réponses.
  // Le Scrum Master peut libérer un prénom (changement d'appareil, navigateur vidé) ; rouvrir le lien libère tous les prénoms.
  const token = trim(body.token);
  const existing = Object.keys(l.participants).find(pid => l.participants[pid].name === member.name);
  if (existing) {
    const rec = l.participants[existing];
    if (token !== existing && !rec.free) throw conflict('Ce prénom est déjà pris sur un autre poste. Demandez au Scrum Master de le libérer.');
    rec.free = false; rec.lastSeen = now;
    return { token: existing, name: member.name, added };
  }
  if (Object.keys(l.participants).length >= MAX_PARTICIPANTS) throw bad('Trop de participants.');
  const pid = crypto.randomBytes(16).toString('base64url');
  l.participants[pid] = { name: member.name, lastSeen: now };
  return { token: pid, name: member.name, added };
}

// Ferme toutes les séances ouvertes (démarrage de Halo : plus aucun écouteur ni tunnel). Renvoie leur nombre.
function closeAllLive(store) {
  let n = 0;
  for (const c of store.d.clients || []) for (const t of c.teams || []) for (const s of t.retroSessions || []) {
    if (s.live && s.live.open) { closeLive(s); n++; }
  }
  for (const c of store.d.clients || []) for (const t of c.teams || []) {
    if (t.daily && t.daily.live && t.daily.live.open) { closeLive(t.daily); n++; }
  }
  return n;
}

module.exports = { LiveError, MAX_PARTICIPANTS, ensureLive, openLive, closeLive, setLiveStep, setRevealed, setVoteOpen, joinParticipant, releaseParticipant, touch, isOnline, isParticipant, closeAllLive, collectStep };
