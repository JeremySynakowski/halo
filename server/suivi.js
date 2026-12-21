'use strict';
// Suivi du Scrum Master entre les sprints : actions décidées en rétrospective et registre des impediments.
// Stockés par équipe (t.actions, t.impediments) ; ce module ne contient que les règles, sans accès disque.
//
//  - Action de rétro : { id, text, owner, due, status: 'open' | 'done' | 'dropped', sprintId, sprintName, createdAt, closedAt, note }
//    + facultatif, si elle est rattachée à un ticket Jira : { key, ticketSummary, ticketType, ticketStatus, ticketDone, closedByJira, ignoreDone }
//    Elle naît pendant la rétrospective d'un sprint et reste ouverte, sprint après sprint, jusqu'à être faite ou abandonnée.
//  - Impediment : { id, text, owner, key, openedAt, resolvedAt, resolution, sprintId, sprintName, createdAt }
//    Un obstacle signalé au daily ; son âge se compte en jours ouvrés tant qu'il n'est pas levé.

const L = require('./logic');

const trim = v => String(v ?? '').trim();
const validDate = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '');
const ACTION_STATUS = ['open', 'done', 'dropped'];
const KEY_RE = /^[A-Z][A-Z0-9_]*-\d+$/;

class InvalidInput extends Error {}
const bad = msg => new InvalidInput(msg);

function sprintOf(body) {
  return { sprintId: Number(body.sprintId) || 0, sprintName: trim(body.sprintName) };
}

/* ----------------------------- Actions de rétrospective ----------------------------- */

function createAction(body, today, now = L.nowISO()) {
  const text = trim(body.text), due = trim(body.due);
  if (!text) throw bad("Le libellé de l'action est obligatoire.");
  if (due && !validDate(due)) throw bad("La date d'échéance n'est pas valide.");
  return { id: L.newID(), text, owner: trim(body.owner), due, status: 'open', ...sprintOf(body), createdAt: now, closedAt: '', note: '' };
}

// Met à jour une action (champs présents dans body seulement). Fermer une action date la clôture ; la rouvrir l'efface.
function updateAction(a, body, today) {
  // Une action close est figée : seule sa réouverture est permise.
  if (a.status !== 'open' && body.status !== 'open' && ['text', 'owner', 'due', 'note', 'key'].some(k => body[k] !== undefined)) {
    throw bad('Cette action est close : rouvrez-la pour la modifier.');
  }
  if (body.text !== undefined) {
    if (!trim(body.text)) throw bad("Le libellé de l'action est obligatoire.");
    a.text = trim(body.text);
  }
  if (body.owner !== undefined) a.owner = trim(body.owner);
  if (body.note !== undefined) a.note = trim(body.note);
  if (body.due !== undefined) {
    if (trim(body.due) && !validDate(trim(body.due))) throw bad("La date d'échéance n'est pas valide.");
    a.due = trim(body.due);
  }
  if (body.key !== undefined) {
    const key = trim(body.key).toUpperCase();
    if (key && !KEY_RE.test(key)) throw bad('Ticket Jira : indiquez une clé comme PAY-12, ou laissez vide.');
    if (key !== (a.key || '')) detachTicket(a);
    if (key) a.key = key;
  }
  if (body.status !== undefined) {
    if (!ACTION_STATUS.includes(body.status)) throw bad("Statut d'action inconnu.");
    if (body.status !== a.status) a.closedAt = body.status === 'open' ? '' : today;
    // Rouverte à la main alors que son ticket est encore terminé : Jira ne la referme pas tant que le ticket n'a pas rouvert.
    if (body.status === 'open' && a.status !== 'open' && a.key && a.ticketDone) a.ignoreDone = true;
    if (body.status === 'open') a.closedByJira = false;
    a.status = body.status;
  }
  return a;
}

/* ----------------------------- Actions et tickets Jira ----------------------------- */

function detachTicket(a) {
  for (const k of ['key', 'ticketSummary', 'ticketType', 'ticketStatus', 'ticketDone', 'closedByJira', 'ignoreDone']) delete a[k];
}

// Contenu du ticket à créer pour une action : résumé sur une ligne (255 caractères au plus), description, échéance, étiquettes.
function ticketRequest(a, ctx = {}) {
  const summary = trim(a.text).replace(/\s+/g, ' ').slice(0, 255);
  const lines = [`Action décidée en rétrospective${a.sprintName ? ` du ${a.sprintName}` : ''}.`];
  if (ctx.teamName) lines.push(`Équipe : ${ctx.teamName}`);
  if (a.owner) lines.push(`Responsable : ${a.owner}`);
  if (a.due) lines.push(`Échéance : ${a.due}`);
  lines.push('', 'Ticket créé depuis Halo.');
  // L'étiquette de l'équipe suit le ticket : sans elle, il sortirait du suivi de l'équipe à la synchronisation suivante.
  return { summary, description: lines.join('\n'), dueDate: validDate(a.due) ? a.due : '', labels: ['halo', 'retro', ...(ctx.teamLabel && !['halo', 'retro'].includes(ctx.teamLabel.toLowerCase()) ? [ctx.teamLabel] : [])] };
}

// Rattache à l'action le ticket qu'on vient de créer.
function linkTicket(a, key, state = {}) {
  a.key = key;
  a.ticketSummary = state.summary || ticketRequest(a).summary;
  a.ticketType = state.type || '';
  a.ticketStatus = state.status || '';
  a.ticketDone = !!state.done;
  a.closedByJira = false;
  delete a.ignoreDone;
  return a;
}

// Applique l'état lu dans Jira. Ticket terminé → l'action ouverte devient « Faite » (sauf si on l'a rouverte à la main).
// Renvoie true si l'action a changé.
function applyTicketState(a, st, today) {
  if (!a.key || !st) return false;
  const before = JSON.stringify([a.ticketSummary, a.ticketType, a.ticketStatus, a.ticketDone, a.status]);
  a.ticketSummary = st.summary || a.ticketSummary || '';
  a.ticketType = st.type || a.ticketType || '';
  a.ticketStatus = st.status || '';
  a.ticketDone = !!st.done;
  if (!st.done) delete a.ignoreDone;
  else if (a.status === 'open' && !a.ignoreDone) {
    a.status = 'done';
    a.closedAt = today;
    a.closedByJira = true;
    const note = `Terminée dans Jira (${a.key})`;
    a.note = a.note ? `${a.note} · ${note}` : note;
  }
  return before !== JSON.stringify([a.ticketSummary, a.ticketType, a.ticketStatus, a.ticketDone, a.status]);
}

const isOpenAction = a => a.status === 'open';
const isLateAction = (a, today) => isOpenAction(a) && !!a.due && a.due < today;

/* ----------------------------- Impediments ----------------------------- */

function createImpediment(body, today, now = L.nowISO()) {
  const text = trim(body.text), key = trim(body.key).toUpperCase(), openedAt = trim(body.openedAt) || today;
  if (!text) throw bad("Le libellé de l'impediment est obligatoire.");
  if (key && !KEY_RE.test(key)) throw bad('Ticket Jira : indiquez une clé comme PAY-12, ou laissez vide.');
  if (!validDate(openedAt) || openedAt > today) throw bad("La date d'ouverture n'est pas valide (au plus aujourd'hui).");
  return { id: L.newID(), text, owner: trim(body.owner), key, openedAt, resolvedAt: '', resolution: '', ...sprintOf(body), createdAt: now };
}

function updateImpediment(x, body, today) {
  // Un impediment levé est figé : seule sa réouverture est permise.
  if (x.resolvedAt && body.resolved !== false && ['text', 'owner', 'key', 'resolution'].some(k => body[k] !== undefined)) {
    throw bad('Cet impediment est levé : rouvrez-le pour le modifier.');
  }
  if (body.text !== undefined) {
    if (!trim(body.text)) throw bad("Le libellé de l'impediment est obligatoire.");
    x.text = trim(body.text);
  }
  if (body.owner !== undefined) x.owner = trim(body.owner);
  if (body.key !== undefined) {
    const key = trim(body.key).toUpperCase();
    if (key && !KEY_RE.test(key)) throw bad('Ticket Jira : indiquez une clé comme PAY-12, ou laissez vide.');
    x.key = key;
  }
  if (body.resolution !== undefined) x.resolution = trim(body.resolution);
  if (body.resolved !== undefined) {
    // Levé aujourd'hui, ou rouvert (la date de levée et la note sont alors effacées).
    if (body.resolved) x.resolvedAt = x.resolvedAt || today;
    else { x.resolvedAt = ''; x.resolution = ''; }
  }
  return x;
}

const isOpenImpediment = x => !x.resolvedAt;
// Âge en jours ouvrés : jusqu'à aujourd'hui s'il est ouvert, jusqu'à sa levée sinon.
const impedimentAge = (x, today) => L.workdaysSince(x.openedAt, x.resolvedAt || today);
// Un impediment ouvert depuis ce nombre de jours ouvrés ou plus mérite l'attention.
const STALE_DAYS = 3;
const isStaleImpediment = (x, today) => isOpenImpediment(x) && impedimentAge(x, today) >= STALE_DAYS;

// Ouverts d'abord (les plus anciens en tête), puis les levés (les plus récents en tête).
function sortImpediments(list) {
  return [...list].sort((x, y) => (isOpenImpediment(y) - isOpenImpediment(x))
    || (isOpenImpediment(x) ? (x.openedAt < y.openedAt ? -1 : x.openedAt > y.openedAt ? 1 : 0) : (x.resolvedAt < y.resolvedAt ? 1 : x.resolvedAt > y.resolvedAt ? -1 : 0)));
}

module.exports = {
  InvalidInput, STALE_DAYS, ACTION_STATUS,
  createAction, updateAction, isOpenAction, isLateAction, ticketRequest, linkTicket, applyTicketState,
  createImpediment, updateImpediment, isOpenImpediment, impedimentAge, isStaleImpediment, sortImpediments,
};
