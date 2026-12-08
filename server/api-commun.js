'use strict';
// Éléments communs au noyau de l'API (server/api.js) et aux routeurs par domaine (server/routes/) : erreurs HTTP et petits utilitaires.

const crypto = require('node:crypto');

class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
const bad = msg => new HttpError(400, msg);
const notFound = msg => new HttpError(404, msg);
const trim = v => String(v ?? '').trim();

function hashPassword(pw, salt) {
  return crypto.pbkdf2Sync(pw, salt, 600000, 32, 'sha256').toString('base64');
}

// Nom affiché dans la salutation : le nom du compte Jira, jamais une adresse email.
const jiraName = who => (/@/.test(String(who || '')) ? '' : String(who || '').trim());

function tokenHint(t) { return t.length <= 4 ? '••••' : '••••' + t.slice(-4); }

function epicScopeStart(t) {
  const out = {};
  const ps = (t.photos || []).filter(p => !p.replaced && t.sprint && p.sprintId === t.sprint.id).sort((a, b) => (a.date < b.date ? -1 : 1));
  for (const p of ps) for (const [k, e] of Object.entries(p.epicProgress || {})) if (!(k in out) && e.total) out[k] = e.total;
  return out;
}

function photoOn(t, date) { return (t.photos || []).findIndex(p => p.date === date && !p.replaced); }

module.exports = { HttpError, bad, notFound, trim, hashPassword, jiraName, tokenHint, epicScopeStart, photoOn };
