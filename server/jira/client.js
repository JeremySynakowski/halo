'use strict';
// Accès Jira de Halo : l'interface étroite que le reste du serveur utilise (profil, boards, sprints, tickets, création
// et rattachement). Les appels HTTP sont dans transport.js, la transformation des réponses dans transformation.js.
// Les tests remplacent cette classe par un double (voir App : option `jira`).

const { JiraHttp, JiraError } = require('./transport');

// Texte JQL entre guillemets : barre oblique et guillemet échappés, caractères de contrôle remplacés (rien ne sort de la chaîne).
const jqlText = s => `"${String(s).replace(/\p{Cc}/gu, ' ').replace(/[\\"]/g, '\\$&')}"`;
const labelClause = label => `labels = ${jqlText(label)}`;
const { dateOnly, toSprint, toIssue, storyPoints, PROGRESS_TYPES, ISSUE_FIELDS } = require('./transformation');

class JiraClient extends JiraHttp {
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

  // Champs « nombre » personnalisés de l'instance ({ id, name, auto }), pour choisir à la main le champ de story points ; `auto` : celui que Halo détecterait seul.
  async numberFields(signal) {
    const fields = await this.get('/rest/api/2/field', signal);
    const auto = this.detectPointsField(fields);
    return fields.filter(x => x.custom && x.schema && x.schema.type === 'number').map(x => ({ id: x.id, name: String(x.name || x.id), auto: auto.split(',').includes(x.id) }));
  }

  // Détection du champ d'estimation, indépendante de la langue. Une instance peut en avoir plusieurs (« Story point estimate » des boards récents et
  // « Story Points » historique, selon le projet) : on les garde tous, séparés par des virgules, et le premier renseigné d'un ticket est lu.
  // Ordre : type interne (« jsw-story-points »), noms exacts, puis noms approchants (français compris) seulement si rien d'autre. '' s'il n'y en a pas.
  detectPointsField(fields) {
    const list = Array.isArray(fields) ? fields.filter(x => x && x.custom) : [];
    const exact = x => /^story points?( estimate)?$/i.test(String(x.name || '').trim());
    const sure = list.filter(x => (x.schema && /story-?points?/i.test(String(x.schema.custom || ''))) || exact(x));
    const found = sure.length ? sure : list.filter(x => (!x.schema || x.schema.type === 'number') && /story ?points?|points? d[e'’ ]?\s*histoire|estimation/i.test(String(x.name || '')));
    return found.map(x => x.id).join(',');
  }

  // Identifiant du champ « Story points », mémorisé : celui choisi dans les paramètres du profil (`pointsOverride`), sinon détecté ; '' s'il n'existe pas ou n'est pas lisible.
  async pointsField(signal) {
    if (this.pointsOverride) return this.pointsOverride;
    if (this._pointsField === undefined) {
      try {
        this._pointsField = this.detectPointsField(await this.get('/rest/api/2/field', signal));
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
  async epicProgress(board, epicKey, signal, label) {
    return this.labelled(label, () => this.epicProgressOf(board, epicKey, signal, label));
  }

  // Étiquette d'équipe : une recherche refusée par Jira (champ Étiquettes restreint, JQL rejeté) est expliquée, pas masquée.
  async labelled(label, fn) {
    try { return await fn(); } catch (e) {
      if (label && e instanceof JiraError && e.status === 400 && /label|étiquette/i.test(e.message)) {
        throw new JiraError(`Jira refuse la recherche par étiquette « ${label} » : le champ Étiquettes est peut-être restreint pour ce compte, ou l'étiquette n'est pas acceptée (${e.message}).`, 400);
      }
      throw e;
    }
  }

  async epicProgressOf(board, epicKey, signal, label) {
    const pf = await this.pointsField(signal);
    const only = label ? ` AND ${labelClause(label)}` : '';
    let jql = `parent = ${epicKey}${only}`;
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
        jql = `"Epic Link" = ${epicKey}${only}`;
      }
    }
  }

  // Story points terminés en fin de sprint (tickets hors sous-tâches, statut « Terminé ») : base de la vélocité. Le travail,
  // pas l'engagement. `until` (AAAA-MM-JJ, sprint terminé) écarte les tickets résolus après la fin du sprint (reportés puis finis plus tard).
  // null (non mesurée, jamais 0) si le champ de points est illisible ou si des tickets sont terminés sans aucune estimation.
  async sprintDonePoints(sprint, signal, until, label) {
    return this.labelled(label, () => this.sprintDonePointsOf(sprint, signal, until, label));
  }

  async sprintDonePointsOf(sprint, signal, until, label) {
    const pf = await this.pointsField(signal);
    if (!pf) return null;
    let sum = 0, finished = 0, estimated = 0;
    for (let start = 0; start < 2000;) {
      const q = new URLSearchParams({ fields: 'status,issuetype,resolutiondate,' + pf, maxResults: '100', startAt: String(start), ...(label ? { jql: labelClause(label) } : {}) });
      const page = await this.get(`/rest/agile/1.0/sprint/${sprint}/issue?${q}`, signal);
      const issues = page.issues || [];
      for (const is of issues) {
        const f = is.fields || {};
        if (f.issuetype && f.issuetype.subtask) continue;
        if (until && f.resolutiondate && dateOnly(f.resolutiondate) > until) continue;
        if (f.status && f.status.statusCategory && f.status.statusCategory.key === 'done') {
          finished++;
          const pts = storyPoints(f, pf);
          if (pts != null) { estimated++; sum += pts; }
        }
      }
      start += issues.length;
      if (issues.length === 0 || start >= (page.total || 0)) break;
    }
    return finished && !estimated ? null : sum;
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

  // Clés des projets que couvre le board (là où créer les tickets d'action), [] si illisibles. Un board multi-projets (BT et DGEF) en a plusieurs.
  async boardProjects(board, signal) {
    try {
      const page = await this.get(`/rest/agile/1.0/board/${board}/project`, signal);
      return (page.values || []).map(v => v && v.key ? String(v.key) : '').filter(Boolean);
    } catch (e) {
      if (signal && signal.aborted) throw e;
      return [];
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

  // `label` : étiquette d'équipe ; absente, tous les tickets du sprint (équipe sans étiquette).
  sprintIssues(sprint, signal, label) {
    return this.labelled(label, () => this.issuesOf(`/rest/agile/1.0/sprint/${sprint}/issue`, `${label ? labelClause(label) + ' ' : ''}ORDER BY Rank ASC`, signal));
  }

  // Tickets d'un board Kanban pour une période (AAAA-MM-JJ, bornes incluses) : tous ceux qui ne sont pas terminés,
  // backlog compris, et ceux terminés pendant la période. Le filtre « updated » allège la requête ; la date de
  // clôture exacte est vérifiée ensuite (Jira Data Center n'a pas de critère JQL sur le changement de catégorie).
  async boardIssues(board, from, to, signal, label) {
    const window = `statusCategory != Done OR updated >= "${from}"`;
    const all = await this.labelled(label, () => this.issuesOf(`/rest/agile/1.0/board/${board}/issue`, `${label ? `(${window}) AND ${labelClause(label)}` : window} ORDER BY Rank ASC`, signal));
    const keep = is => !is.done || (is.closedAt >= from && (!to || is.closedAt <= to));
    const isSub = is => /sous[- ]?t[âa]che|sub[- ]?task/i.test(is.type || '');
    const kept = new Set(all.filter(is => !isSub(is) && keep(is)).map(is => is.key));
    const listed = new Set(all.map(is => is.key));
    // Une sous-tâche suit son parent : affichée si son parent l'est (ou, parent absent du board, selon son propre état).
    return all.filter(is => (isSub(is) ? (listed.has(is.parent) ? kept.has(is.parent) : keep(is)) : kept.has(is.key)));
  }

  // Tickets d'un board terminés entre deux dates (AAAA-MM-JJ, `to` vide = jusqu'à aujourd'hui), hors sous-tâches et
  // epics : base du débit d'une équipe Kanban. Lecture légère (ni changelog ni sous-tâches) ; date de clôture vérifiée ici.
  async boardDone(board, from, to, signal, label) {
    return this.labelled(label, () => this.boardDoneOf(board, from, to, signal, label));
  }

  async boardDoneOf(board, from, to, signal, label) {
    const out = [];
    for (let start = 0; start < 3000;) {
      const q = new URLSearchParams({ jql: `statusCategory = Done AND updated >= "${from}"${label ? ` AND ${labelClause(label)}` : ''}`, fields: 'issuetype,status,resolutiondate,statuscategorychangedate',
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

  // Étiquettes seules (ni historique, ni sous-tâches, ni epics), pour signaler les tickets qui échappent aux équipes. `scope` : { sprint }
  // pour un sprint, { board, from, to } pour un board Kanban (mêmes tickets que le tableau : non terminés, ou terminés pendant la période).
  // Renvoie [{ key, labels }].
  async labelSurvey(scope, signal) {
    const path = scope.sprint ? `/rest/agile/1.0/sprint/${scope.sprint}/issue` : `/rest/agile/1.0/board/${scope.board}/issue`;
    const jql = scope.sprint ? '' : `statusCategory != Done OR updated >= "${scope.from}"`;
    const out = [];
    for (let start = 0; start < 5000;) {
      const q = new URLSearchParams({ fields: 'labels,issuetype,status,resolutiondate,statuscategorychangedate', maxResults: '100', startAt: String(start), ...(jql ? { jql } : {}) });
      const page = await this.get(`${path}?${q}`, signal);
      const issues = page.issues || [];
      for (const is of issues) {
        const f = is.fields || {}, type = f.issuetype || {};
        if (type.subtask || /sous[- ]?t[âa]che|sub[- ]?task/i.test(type.name || '') || type.hierarchyLevel === 1 || /^(epic|épopée|epopee)$/i.test(type.name || '')) continue;
        if (!scope.sprint && f.status && f.status.statusCategory && f.status.statusCategory.key === 'done') {
          const closedAt = dateOnly(f.resolutiondate || f.statuscategorychangedate || '');
          if (!(closedAt >= scope.from && (!scope.to || closedAt <= scope.to))) continue;
        }
        out.push({ key: is.key, labels: Array.isArray(f.labels) ? f.labels.filter(x => typeof x === 'string') : [] });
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

module.exports = { JiraClient, JiraError };
