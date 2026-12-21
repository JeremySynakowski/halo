'use strict';
// Faux Jira local pour les tests de parcours : juste ce que Halo lit (profil, board, sprints, tickets du sprint).
// Équipe « Équipe Test » (board 1), sprint actif 10 et un sprint terminé 9.
// ctl.kanban : { idDuBoard: [tickets] } pour des boards sans sprints (leurs sprints répondent 400, comme Jira).

const http = require('node:http');

const pad = n => String(n).padStart(2, '0');
const day = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const cat = { todo: { key: 'new', name: 'À faire' }, doing: { key: 'indeterminate', name: 'En cours' }, done: { key: 'done', name: 'Terminé' } };

function issue(id, key, type, summary, status, points, assignee, closed) {
  const now = closed || new Date().toISOString();
  return { id: String(id), key, fields: {
    labels: ['equipe-test'], summary, issuetype: { name: type, subtask: false }, status: { name: cat[status].name, statusCategory: { key: cat[status].key } },
    assignee: assignee ? { displayName: assignee } : null, customfield_10016: points, statuscategorychangedate: now,
    ...(status === 'done' ? { resolutiondate: now } : {}) },
    changelog: { histories: [] } };
}

// Filtre « labels = "x" » du JQL reçu (guillemets et barres obliques échappés, casse ignorée) ; sans clause, tout passe.
function parLabel(list, jql) {
  const m = /labels = "((?:[^"\\]|\\.)*)"/.exec(jql || '');
  if (!m) return list;
  const label = m[1].replace(/\\(.)/g, '$1').toLowerCase();
  return list.filter(is => ((is.fields || {}).labels || []).some(x => String(x).toLowerCase() === label));
}

function start(port = 0) {
  const today = new Date();
  const monday = new Date(today); monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
  const end = new Date(monday); end.setDate(monday.getDate() + 11);
  const prevStart = new Date(monday); prevStart.setDate(monday.getDate() - 14);
  const prevEnd = new Date(monday); prevEnd.setDate(monday.getDate() - 3);
  const sprints = [
    { id: 9, name: 'Sprint 9', state: 'closed', startDate: day(prevStart) + 'T08:00:00.000Z', endDate: day(prevEnd) + 'T17:00:00.000Z', goal: '' },
    { id: 10, name: 'Sprint 10', state: 'active', startDate: day(monday) + 'T08:00:00.000Z', endDate: day(end) + 'T17:00:00.000Z', goal: 'Livrer le paiement en un clic' },
  ];
  const issues = {
    10: [issue(1, 'PAY-1', 'Story', 'Paiement en un clic', 'doing', 5, 'Alice Martin'),
      issue(2, 'PAY-2', 'Story', 'Reçu par email', 'done', 3, 'Bruno Leroy'),
      issue(3, 'PAY-3', 'Bug', 'Arrondi des centimes', 'doing', 2, 'Alice Martin'),
      issue(4, 'PAY-4', 'Story', 'Historique des paiements', 'todo', 8, '')],
    9: [issue(5, 'PAY-0', 'Story', 'Socle de paiement', 'done', 8, 'Bruno Leroy')],
  };
  const calls = [], jqls = [];   // jqls : requêtes avec filtre d'étiquette reçues
  // Écriture : tickets créés par Halo (hors sprint), corps reçus, refus simulé (403) et projet du board.
  const extra = [], created = [], ctl = { orphans: [], denyCreate: false, boardName: '', project: 'PAY', extraBoards: [], failBoard: 0, kanban: {}, denyLabelSearch: false };
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    calls.push(url.pathname);
    // Recherche par étiquette refusée (champ restreint) : Jira répond 400 dès que le JQL cite « labels ».
    if (ctl.denyLabelSearch && /labels\s*=/.test(url.searchParams.get('jql') || '')) return (res.writeHead(400, { 'Content-Type': 'application/json' }), res.end(JSON.stringify({ errorMessages: ["Field 'labels' does not exist or you do not have permission to view it."] })));
    if (/labels\s*=/.test(url.searchParams.get('jql') || '')) jqls.push(url.searchParams.get('jql'));
    const send = (code, v) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(v)); };
    const p = url.pathname;
    let m;
    if (req.method === 'POST' && p === '/rest/api/2/issue') {
      let raw = '';
      for await (const ch of req) raw += ch;
      const body = JSON.parse(raw || '{}');
      if (ctl.denyCreate) return send(403, { errorMessages: ['Vous n\'avez pas la permission.'] });
      if (!body.fields || !body.fields.project || body.fields.project.key !== ctl.project) return send(400, { errors: { project: 'Projet inconnu.' } });
      created.push(body.fields);
      const key = `${ctl.project}-${100 + created.length}`;
      extra.push(issue(100 + created.length, key, body.fields.issuetype.name, body.fields.summary, 'todo', null, ''));
      return send(201, { id: String(100 + created.length), key });
    }
    if (/^\/rest\/agile\/1\.0\/board\/\d+\/project$/.test(p)) return send(200, { values: ctl.projects ? ctl.projects.map(k => ({ key: k, name: k })) : ctl.project ? [{ key: ctl.project, name: 'Paiement' }] : [] });
    if (p === '/rest/api/2/myself') return send(200, { displayName: 'Sam Scrum' });
    if ((m = /^\/rest\/api\/2\/issue\/([A-Z0-9_-]+)$/.exec(p))) {
      const is = [...Object.values(issues).flat(), ...extra].find(x => x.key === m[1]);
      return is ? send(200, { key: is.key, fields: { summary: is.fields.summary, issuetype: is.fields.issuetype, status: is.fields.status } }) : send(404, {});
    }
    if (p === '/rest/api/2/status') return send(200, Object.values(cat).map((c, i) => ({ id: String(i + 1), name: c.name, statusCategory: { key: c.key } })));
    if (p === '/rest/api/2/field') return send(200, [{ id: 'customfield_10016', name: 'Story point estimate', custom: true, schema: { type: 'number', custom: 'com.pyxis.greenhopper.jira:jsw-story-points' } }]);
    if (p === '/rest/agile/1.0/board') return send(200, { isLast: true, values: [{ id: 1, name: ctl.boardName || 'Équipe Test', type: 'scrum' }, ...ctl.extraBoards] });
    // Board en panne (test d'une équipe dont la synchronisation échoue) : ses sprints répondent 500.
    if (ctl.failBoard && p === `/rest/agile/1.0/board/${ctl.failBoard}/sprint`) return send(500, {});
    if ((m = /^\/rest\/agile\/1\.0\/board\/(\d+)\/sprint$/.exec(p)) && ctl.kanban[m[1]]) return send(400, { errorMessages: ['The board does not support sprints'] });
    if ((m = /^\/rest\/agile\/1\.0\/board\/(\d+)\/issue$/.exec(p)) && ctl.kanban[m[1]] && /statusCategory/.test(url.searchParams.get('jql') || '')) {
      calls.push('jql:' + url.searchParams.get('jql'));
      { const list = parLabel(ctl.kanban[m[1]], url.searchParams.get('jql')); return send(200, { total: list.length, issues: list }); }
    }
    if ((m = /^\/rest\/agile\/1\.0\/board\/\d+\/sprint$/.exec(p))) {
      const states = (url.searchParams.get('state') || '').split(',');
      return send(200, { isLast: true, values: sprints.filter(s => states.includes(s.state)) });
    }
    if ((m = /^\/rest\/agile\/1\.0\/sprint\/(\d+)$/.exec(p))) {
      const s = sprints.find(x => x.id === +m[1]);
      return s ? send(200, s) : send(404, {});
    }
    if ((m = /^\/rest\/agile\/1\.0\/sprint\/(\d+)\/issue$/.exec(p))) {
      const filtered = /labels\s*=/.test(url.searchParams.get('jql') || '');
      // Sans filtre d'étiquette (lecture légère des anomalies) : les tickets sans étiquette d'équipe de `ctl.orphans` s'ajoutent à ceux du sprint 10.
      const list = filtered ? parLabel(issues[m[1]] || [], url.searchParams.get('jql')) : [...(issues[m[1]] || []), ...(m[1] === '10' ? ctl.orphans : [])];
      return send(200, { total: list.length, issues: list });
    }
    if (/^\/rest\/agile\/1\.0\/board\/\d+\/issue$/.test(p)) return send(200, { total: 0, issues: [] });
    send(404, { error: p });
  });
  return new Promise(resolve => server.listen(port, '127.0.0.1', () => resolve({
    url: `http://127.0.0.1:${server.address().port}`, calls, jqls, created, ctl, sprints, issues,
    // Passe un ticket (de Halo ou du sprint) dans l'état voulu : 'todo', 'doing' ou 'done'.
    setStatus: (key, status) => { const is = [...Object.values(issues).flat(), ...extra].find(x => x.key === key); is.fields.status = { name: cat[status].name, statusCategory: { key: cat[status].key } }; },
    issue,
    close: () => new Promise(r => { server.closeAllConnections(); server.close(r); }),
  })));
}

module.exports = { start };
