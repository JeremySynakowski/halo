'use strict';
// Client de l'API REST Jira (Cloud ou Data Center), authentifié par adresse email + jeton d'API.

class JiraError extends Error {
  constructor(message, status = 0) { super(message); this.status = status; }
}

const dateOnly = s => (s && s.length >= 10 ? s.slice(0, 10) : s || '');
const toSprint = v => ({ id: v.id, name: v.name, state: v.state || '', start: dateOnly(v.startDate), end: dateOnly(v.endDate), goal: v.goal || '', closedOn: dateOnly(v.completeDate) });

// Changements de statut du changelog, du plus ancien au plus récent (les 20 derniers suffisent pour le daily).
function statusTransitions(changelog) {
  const out = [];
  for (const h of (changelog && changelog.histories) || []) {
    for (const i of h.items || []) if (i.field === 'status' && h.created) out.push({ at: h.created, from: i.fromString || '', to: i.toString || '' });
  }
  return out.sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).slice(-20);
}

// Date d'entrée dans le statut actuel : dernier changement de statut du changelog. Le changelog renvoyé
// peut être tronqué ; la date de changement de catégorie de statut, toujours exacte, sert de minimum.
function statusSince(changelog, categoryChange) {
  let since = categoryChange || '';
  for (const h of (changelog && changelog.histories) || []) {
    if ((h.items || []).some(i => i.field === 'status') && h.created && Date.parse(h.created) > Date.parse(since || 0)) since = h.created;
  }
  return dateOnly(since);
}

// Début du travail (âge et cycle time des équipes Kanban) : premier passage dans un statut de la catégorie « en cours »
// d'après le changelog ; cats : { id ou nom de statut → clé de catégorie }. À défaut (changelog tronqué, catégories
// illisibles), un ticket en cours a commencé à son dernier changement de catégorie ; un ticket terminé ou à faire, jamais.
function startedAt(changelog, cats, f) {
  const cat = i => (cats && (cats[i.to] || cats['n:' + String(i.toString || '').toLowerCase()])) || '';
  const starts = [];
  for (const h of (changelog && changelog.histories) || []) {
    if (h.created && (h.items || []).some(i => i.field === 'status' && cat(i) === 'indeterminate')) starts.push(h.created);
  }
  if (starts.length) return dateOnly(starts.sort((a, b) => Date.parse(a) - Date.parse(b))[0]);
  const current = f && f.status && f.status.statusCategory && f.status.statusCategory.key;
  return current === 'indeterminate' ? dateOnly(f.statuscategorychangedate || '') : '';
}

// Types pris en compte dans l'avancement d'une epic : user stories, bugs et enablers, quelle que soit la langue.
const PROGRESS_TYPES = /story|r[ée]cit|histoire|bug|bogue|anomalie|enabler|habilitant|facilitateur/i;

// changelog (demandé à part) : date du dernier changement de statut ; flagged : drapeau « signalé » du board.
// epic : lien d'epic des projets classiques (API Agile) ; ailleurs, l'epic est le parent de niveau 1.
const ISSUE_FIELDS = 'summary,status,assignee,duedate,issuetype,resolutiondate,statuscategorychangedate,parent,flagged,epic';

// Le parent est-il une epic ? Niveau 1 de la hiérarchie Jira, ou à défaut nom du type (epic renommée comprise si le niveau est fourni).
function parentEpic(p) {
  if (!p || !p.key) return null;
  const t = (p.fields && p.fields.issuetype) || {};
  const isEpic = t.hierarchyLevel !== undefined ? t.hierarchyLevel === 1 : /epic|épopée|epopee/i.test(t.name || '');
  return isEpic ? { key: p.key, summary: (p.fields && p.fields.summary) || '' } : null;
}

// Estimation en story points : champ personnalisé dont l'identifiant varie d'une instance à l'autre.
function storyPoints(f, field) {
  const v = field ? f[field] : null;
  return typeof v === 'number' && isFinite(v) ? v : null;
}

function toIssue(is, pointsField, cats) {
  const f = is.fields || {};
  return {
    points: storyPoints(f, pointsField),
    key: is.key,
    type: (f.issuetype && f.issuetype.name) || '',
    summary: f.summary || '',
    status: (f.status && f.status.name) || '',
    // Catégorie du statut : 'new' (à faire), 'indeterminate' (en cours) ou 'done' (terminé).
    statusCategory: (f.status && f.status.statusCategory && f.status.statusCategory.key) || '',
    parent: (f.parent && f.parent.key) || '',
    flagged: !!f.flagged,
    epic: parentEpic(f.parent) || (f.epic && f.epic.key ? { key: f.epic.key, summary: f.epic.summary || f.epic.name || '' } : null),
    statusSince: statusSince(is.changelog, f.statuscategorychangedate),
    startedAt: startedAt(is.changelog, cats, f),
    transitions: statusTransitions(is.changelog),
    done: !!(f.status && f.status.statusCategory && f.status.statusCategory.key === 'done'),
    assignee: (f.assignee && f.assignee.displayName) || '',
    dueDate: f.duedate || '',
    // Date de clôture : date de résolution, sinon date du dernier changement de catégorie de statut.
    closedAt: dateOnly(f.resolutiondate || f.statuscategorychangedate || ''),
  };
}

// Erreur de lecture : reprend l'explication de Jira quand il en donne une (« The board does not support sprints », par exemple).
async function readError(resp) {
  let detail = '';
  try {
    const j = await resp.json();
    detail = [...(j.errorMessages || []), ...Object.values(j.errors || {})].filter(x => typeof x === 'string' && x).join(' ; ').slice(0, 300);
  } catch (e) { /* corps absent ou illisible */ }
  // Formulations anglaise et française (« La tableau ne prend pas les sprints en charge »), selon la langue de l'instance.
  if (/sprint/i.test(detail) && /support|en charge/i.test(detail)) {
    const e = new JiraError("Ce board n'utilise pas les sprints (board Kanban ou projet géré par l'équipe sans sprints).", resp.status);
    e.noSprints = true; // la synchronisation passe alors l'équipe en suivi Kanban
    return e;
  }
  return new JiraError(`Erreur Jira (HTTP ${resp.status})${detail ? ` : ${detail}` : ''}.`, resp.status);
}

// Message lisible d'un refus de Jira à une écriture (le détail des champs refusés est repris tel que Jira le donne).
async function writeError(resp) {
  let detail = '';
  try {
    const j = await resp.json();
    detail = [...(j.errorMessages || []), ...Object.values(j.errors || {})].filter(Boolean).join(' ; ');
  } catch (e) { /* corps absent ou illisible */ }
  if (resp.status === 401) return new JiraError("Identifiants Jira refusés : l'adresse email ou le jeton d'API est invalide ou expiré.", 401);
  if (resp.status === 403) return new JiraError("Jira refuse la création du ticket (403) : votre compte n'a pas le droit « Créer des tickets » dans ce projet, ou la politique de l'organisation l'interdit.", 403);
  if (resp.status === 404) return new JiraError('Projet Jira introuvable (404) : vérifiez la clé du projet dans les Paramètres.', 404);
  if (resp.status === 429) return new JiraError('Jira limite le nombre de requêtes ; réessayez dans quelques instants.', 429);
  return new JiraError(`Jira a refusé la création du ticket${detail ? ` : ${detail}` : ` (HTTP ${resp.status})`}.`, resp.status);
}

class JiraClient {
  constructor(base, email, token) {
    this.base = String(base).trim().replace(/\/+$/, '');
    this.email = String(email).trim();
    this.token = String(token).trim();
  }

  // get appelle l'API ; `signal` permet d'imposer un délai global (par exemple 10 s avant la photo).
  get(path, signal) { return this.request(path, signal); }

  // post écrit dans Jira (création de ticket). Jamais rejoué après un délai : une création ne se répète pas à l'aveugle.
  post(path, body, signal) { return this.request(path, signal, { method: 'POST', body }); }

  async request(path, signal, opt = {}) {
    const write = opt.method === 'POST';
    for (let attempt = 0; attempt < 2; attempt++) {
      let resp;
      try {
        const timeout = AbortSignal.timeout(20000);
        resp = await fetch(this.base + path, {
          method: opt.method || 'GET',
          headers: {
            Authorization: 'Basic ' + Buffer.from(`${this.email}:${this.token}`).toString('base64'),
            Accept: 'application/json',
            ...(write ? { 'Content-Type': 'application/json' } : {}),
          },
          ...(write ? { body: JSON.stringify(opt.body) } : {}),
          signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        });
      } catch (e) {
        if (signal && signal.aborted) throw new JiraError("Jira n'a pas répondu à temps.");
        const cause = e.cause && (e.cause.code || e.cause.message) ? ` (${e.cause.code || e.cause.message})` : '';
        throw new JiraError(`Jira est injoignable${cause}. Vérifiez l'URL et votre accès réseau ou VPN.`);
      }
      if (write && resp.status >= 400) throw await writeError(resp);
      if (resp.status === 429 && attempt === 0) {
        let wait = Number(resp.headers.get('retry-after')) || 5;
        if (wait <= 0 || wait > 10) wait = 5;
        await new Promise(r => setTimeout(r, wait * 1000));
        continue;
      }
      switch (true) {
        case resp.status === 401:
          throw new JiraError("Identifiants Jira refusés : l'adresse email ou le jeton d'API est invalide ou expiré.", 401);
        case resp.status === 403:
          throw new JiraError("Jira refuse l'accès (403). Cause probable : politique de l'organisation (adresse IP non autorisée, jetons d'API désactivés) ou droits insuffisants sur le board. À vérifier avec l'administrateur Atlassian.", 403);
        case resp.status === 404:
          throw new JiraError("Ressource Jira introuvable (404). Vérifiez l'URL de l'instance et le board.", 404);
        case resp.status === 429:
          throw new JiraError('Jira limite le nombre de requêtes ; réessayez dans quelques instants.', 429);
        case resp.status >= 300:
          throw await readError(resp);
      }
      try {
        return await resp.json();
      } catch (e) {
        throw new JiraError("Réponse Jira illisible. L'URL pointe-t-elle bien vers une instance Jira ?");
      }
    }
    throw new JiraError('Jira limite le nombre de requêtes ; réessayez dans quelques instants.', 429);
  }

  // Catégorie de chaque statut de l'instance ({ id → clé, 'n:'+nom en minuscules → clé }), mémorisée ; {} si illisible.
  async statusCategories(signal) {
    if (this._statusCats === undefined) {
      try {
        const list = await this.get('/rest/api/2/status', signal);
        this._statusCats = {};
        for (const x of Array.isArray(list) ? list : []) {
          const k = x.statusCategory && x.statusCategory.key;
          if (!k) continue;
          this._statusCats[String(x.id)] = k;
          this._statusCats['n:' + String(x.name || '').toLowerCase()] = k;
        }
      } catch (e) {
        if (signal && signal.aborted) throw e;
        this._statusCats = {};
      }
    }
    return this._statusCats;
  }

  // Identifiant du champ « Story points » (ou « Story point estimate »), mémorisé ; '' s'il n'existe pas ou n'est pas lisible.
  async pointsField(signal) {
    if (this._pointsField === undefined) {
      try {
        const fields = await this.get('/rest/api/2/field', signal);
        const named = n => fields.filter(x => x.custom && String(x.name || '').trim().toLowerCase() === n);
        const f = named('story point estimate')[0] || named('story points')[0] || fields.find(x => x.custom && /^story points?( estimate)?$/i.test(String(x.name || '').trim()));
        this._pointsField = f ? f.id : '';
      } catch (e) {
        if (signal && signal.aborted) throw e;
        this._pointsField = '';
      }
    }
    return this._pointsField;
  }

  async myself(signal) {
    const me = await this.get('/rest/api/2/myself', signal);
    return me.displayName || me.name || this.email;
  }

  // Boards du compte : type « scrum », « kanban » ou « simple » (projet géré par l'équipe, dont l'API ne distingue
  // pas Scrum et Kanban : un board « simple » sans sprints est reconnu à la première synchronisation).
  async boards(signal) {
    const all = [];
    for (let start = 0; start < 1000;) {
      const page = await this.get(`/rest/agile/1.0/board?maxResults=50&startAt=${start}`, signal);
      const values = page.values || [];
      all.push(...values.map(b => ({ id: b.id, name: b.name, type: b.type || '' })));
      if (page.isLast || values.length === 0) break;
      start += values.length;
    }
    return all;
  }

  // Avancement d'une epic : ses US, bugs et enablers terminés sur l'ensemble de ses US, bugs et enablers (tous sprints
  // et backlog confondus ; tâches et sous-tâches exclues). JQL « parent » (Jira Cloud) ; à défaut « Epic Link » (Data Center).
  async epicProgress(board, epicKey, signal) {
    const pf = await this.pointsField(signal);
    let jql = `parent = ${epicKey}`;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        let done = 0, total = 0, pointsLeft = 0, pointsDone = 0, unestimated = 0; // points restants ; tickets restants sans estimation
        const doneDates = []; // dates de clôture, pour estimer le rythme de l'epic
        for (let start = 0; start < 1000;) {
          const q = new URLSearchParams({ jql, fields: 'status,issuetype,resolutiondate,statuscategorychangedate' + (pf ? ',' + pf : ''), maxResults: '100', startAt: String(start) });
          const page = await this.get(`/rest/agile/1.0/board/${board}/issue?${q}`, signal);
          const issues = page.issues || [];
          for (const is of issues) {
            const f = is.fields || {};
            if (!f.issuetype || f.issuetype.subtask || !PROGRESS_TYPES.test(f.issuetype.name || '')) continue;
            total++;
            if (f.status && f.status.statusCategory && f.status.statusCategory.key === 'done') {
              done++;
              const d = dateOnly(f.resolutiondate || f.statuscategorychangedate || '');
              if (d) doneDates.push(d);
              pointsDone += storyPoints(f, pf) || 0;
            } else {
              const pts = storyPoints(f, pf);
              if (pts == null) unestimated++; else pointsLeft += pts;
            }
          }
          start += issues.length;
          if (issues.length === 0 || start >= (page.total || 0)) break;
        }
        return { done, total, doneDates, pointsLeft, pointsDone, unestimated };
      } catch (e) {
        if (attempt || !(e instanceof JiraError) || e.status < 400 || e.status >= 500 || e.status === 401 || e.status === 403) throw e;
        jql = `"Epic Link" = ${epicKey}`;
      }
    }
  }

  // Story points terminés en fin de sprint (tickets hors sous-tâches, statut « Terminé ») : base de la vélocité. Le travail,
  // pas l'engagement. `until` (AAAA-MM-JJ, sprint terminé) écarte les tickets résolus après la fin du sprint (reportés puis finis plus tard).
  async sprintDonePoints(sprint, signal, until) {
    const pf = await this.pointsField(signal);
    if (!pf) return 0;
    let sum = 0;
    for (let start = 0; start < 2000;) {
      const q = new URLSearchParams({ fields: 'status,issuetype,resolutiondate,' + pf, maxResults: '100', startAt: String(start) });
      const page = await this.get(`/rest/agile/1.0/sprint/${sprint}/issue?${q}`, signal);
      const issues = page.issues || [];
      for (const is of issues) {
        const f = is.fields || {};
        if (f.issuetype && f.issuetype.subtask) continue;
        if (until && f.resolutiondate && dateOnly(f.resolutiondate) > until) continue;
        if (f.status && f.status.statusCategory && f.status.statusCategory.key === 'done') sum += storyPoints(f, pf) || 0;
      }
      start += issues.length;
      if (issues.length === 0 || start >= (page.total || 0)) break;
    }
    return sum;
  }

  // Libellé (résumé) et type d'un ticket, par sa clé ; JiraError si le ticket est introuvable ou inaccessible.
  async issueInfo(key, signal) {
    const is = await this.get(`/rest/api/2/issue/${encodeURIComponent(key)}?fields=summary,issuetype`, signal);
    const f = is.fields || {};
    return { summary: f.summary || '', type: (f.issuetype && f.issuetype.name) || '' };
  }

  // Libellé, type et statut d'un ticket ; `done` si sa catégorie de statut est « terminé ».
  async issueState(key, signal) {
    const is = await this.get(`/rest/api/2/issue/${encodeURIComponent(key)}?fields=summary,issuetype,status`, signal);
    const f = is.fields || {}, st = f.status || {};
    return { summary: f.summary || '', type: (f.issuetype && f.issuetype.name) || '', status: st.name || '', done: !!(st.statusCategory && st.statusCategory.key === 'done') };
  }

  // Clé du premier projet du board (là où créer les tickets d'action), ou ''.
  async boardProject(board, signal) {
    try {
      const page = await this.get(`/rest/agile/1.0/board/${board}/project`, signal);
      const v = (page.values || [])[0];
      return v && v.key ? String(v.key) : '';
    } catch (e) {
      if (signal && signal.aborted) throw e;
      return '';
    }
  }

  // Crée un ticket et renvoie sa clé. `dueDate` (AAAA-MM-JJ) et `labels` sont facultatifs.
  async createIssue({ project, type, summary, description, dueDate, labels }, signal) {
    const fields = { project: { key: project }, issuetype: { name: type }, summary, description: description || '' };
    if (dueDate) fields.duedate = dueDate;
    if (labels && labels.length) fields.labels = labels;
    const r = await this.post('/rest/api/2/issue', { fields }, signal);
    if (!r || !r.key) throw new JiraError('Jira a répondu sans clé de ticket.');
    return r.key;
  }

  // Date d'échéance d'un ticket (celle d'une epic, pour la comparer à sa fin estimée).
  async dueDate(key, signal) {
    const is = await this.get(`/rest/agile/1.0/issue/${encodeURIComponent(key)}?fields=duedate`, signal);
    return (is.fields && is.fields.duedate) || '';
  }

  async activeSprint(board, signal) {
    const page = await this.get(`/rest/agile/1.0/board/${board}/sprint?state=active`, signal);
    const v = (page.values || [])[0];
    return v ? toSprint(v) : null;
  }

  async sprint(id, signal) {
    return toSprint(await this.get(`/rest/agile/1.0/sprint/${id}`, signal));
  }

  // Sprints actifs et à venir du board, puis les 10 derniers sprints terminés.
  async sprints(board, signal) {
    const all = [];
    for (let start = 0; start < 1000;) {
      const page = await this.get(`/rest/agile/1.0/board/${board}/sprint?state=active,future,closed&maxResults=50&startAt=${start}`, signal);
      const values = page.values || [];
      all.push(...values.map(toSprint));
      if (page.isLast || values.length === 0) break;
      start += values.length;
    }
    const open = all.filter(s => s.state !== 'closed');
    const closed = all.filter(s => s.state === 'closed').reverse().slice(0, 10);
    return open.concat(closed);
  }

  sprintIssues(sprint, signal) {
    return this.issuesOf(`/rest/agile/1.0/sprint/${sprint}/issue`, 'ORDER BY Rank ASC', signal);
  }

  // Tickets d'un board Kanban pour une période (AAAA-MM-JJ, bornes incluses) : tous ceux qui ne sont pas terminés,
  // backlog compris, et ceux terminés pendant la période. Le filtre « updated » allège la requête ; la date de
  // clôture exacte est vérifiée ensuite (Jira Data Center n'a pas de critère JQL sur le changement de catégorie).
  async boardIssues(board, from, to, signal) {
    const all = await this.issuesOf(`/rest/agile/1.0/board/${board}/issue`, `statusCategory != Done OR updated >= "${from}" ORDER BY Rank ASC`, signal);
    const keep = is => !is.done || (is.closedAt >= from && (!to || is.closedAt <= to));
    const isSub = is => /sous[- ]?t[âa]che|sub[- ]?task/i.test(is.type || '');
    const kept = new Set(all.filter(is => !isSub(is) && keep(is)).map(is => is.key));
    const listed = new Set(all.map(is => is.key));
    // Une sous-tâche suit son parent : affichée si son parent l'est (ou, parent absent du board, selon son propre état).
    return all.filter(is => (isSub(is) ? (listed.has(is.parent) ? kept.has(is.parent) : keep(is)) : kept.has(is.key)));
  }

  // Tickets d'un board terminés entre deux dates (AAAA-MM-JJ, `to` vide = jusqu'à aujourd'hui), hors sous-tâches et
  // epics : base du débit d'une équipe Kanban. Lecture légère (ni changelog ni sous-tâches) ; date de clôture vérifiée ici.
  async boardDone(board, from, to, signal) {
    const out = [];
    for (let start = 0; start < 3000;) {
      const q = new URLSearchParams({ jql: `statusCategory = Done AND updated >= "${from}"`, fields: 'issuetype,status,resolutiondate,statuscategorychangedate',
        maxResults: '100', startAt: String(start) });
      const page = await this.get(`/rest/agile/1.0/board/${board}/issue?${q}`, signal);
      const issues = page.issues || [];
      for (const is of issues) {
        const f = is.fields || {}, type = f.issuetype || {};
        if (type.subtask || /sous[- ]?t[âa]che|sub[- ]?task/i.test(type.name || '') || type.hierarchyLevel === 1 || /^(epic|épopée|epopee)$/i.test(type.name || '')) continue;
        if (!(f.status && f.status.statusCategory && f.status.statusCategory.key === 'done')) continue;
        const closedAt = dateOnly(f.resolutiondate || f.statuscategorychangedate || '');
        if (closedAt && closedAt >= from && (!to || closedAt <= to)) out.push({ key: is.key, closedAt });
      }
      start += issues.length;
      if (issues.length === 0 || start >= (page.total || 0)) break;
    }
    return out;
  }

  async issuesOf(path, jql, signal) {
    const out = [];
    const pf = await this.pointsField(signal);
    const fieldList = ISSUE_FIELDS + (pf ? ',' + pf : '');
    const cats = await this.statusCategories(signal);
    const subtaskKeys = new Map(); // clé du parent → clés de ses sous-tâches
    for (let start = 0; start < 2000;) {
      // Ordre du board (Rank) : c'est l'ordre de priorité des sujets dans Jira.
      const q = new URLSearchParams({ jql, fields: fieldList + ',subtasks', expand: 'changelog', maxResults: '100', startAt: String(start) });
      const page = await this.get(`${path}?${q}`, signal);
      const issues = page.issues || [];
      for (const is of issues) {
        out.push(toIssue(is, pf, cats));
        const subs = ((is.fields || {}).subtasks || []).map(x => x.key);
        if (subs.length) subtaskKeys.set(is.key, subs);
      }
      start += issues.length;
      if (issues.length === 0 || start >= (page.total || 0)) break;
    }
    // Les sous-tâches ne sont pas toujours rattachées au sprint de leur parent (projets gérés par l'équipe
    // notamment) : celles que le sprint ne renvoie pas sont lues une à une et placées juste après leur parent.
    const seen = new Set(out.map(i => i.key));
    const q = new URLSearchParams({ fields: fieldList, expand: 'changelog' });
    for (const [parent, keys] of subtaskKeys) {
      const missing = keys.filter(k => !seen.has(k));
      if (!missing.length) continue;
      const subs = [];
      for (const key of missing) {
        try { subs.push(toIssue(await this.get(`/rest/agile/1.0/issue/${encodeURIComponent(key)}?${q}`, signal), pf, cats)); } catch (e) {
          if (!(e instanceof JiraError) || e.status !== 404) throw e; // sous-tâche supprimée ou non visible : ignorée
        }
      }
      subs.forEach(x => { x.parent = x.parent || parent; seen.add(x.key); });
      const at = out.findIndex(i => i.key === parent);
      let after = at + 1;
      while (after < out.length && out[after].parent === parent) after++;
      out.splice(after, 0, ...subs);
    }
    return out;
  }
}

module.exports = { JiraClient, JiraError, startedAt };
