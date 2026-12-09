'use strict';
// Transport HTTP vers l'API REST Jira (Cloud ou Data Center), authentifié par adresse email + jeton d'API :
// requêtes, nouvelle tentative sur 429, délais et messages d'erreur lisibles. Aucune règle métier ici.

class JiraError extends Error {
  constructor(message, status = 0) { super(message); this.status = status; }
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

class JiraHttp {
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

}

module.exports = { JiraHttp, JiraError };
