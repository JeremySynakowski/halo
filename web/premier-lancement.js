'use strict';

// Premier lancement : création d'un profil client, choix du tableau, équipe.
// Utilise le socle (esc, modal, ico…) et app.js (S, api, active, load, render…) au moment des appels, jamais au chargement.

// ---------- Premier lancement : création d'un profil client ----------
function clientFormFields(c = {}) {
  return `
    <label class="field"><span>Nom du client</span><input type="text" name="name" value="${esc(c.name)}" required></label>
    <label class="field"><span>URL de l'instance Jira</span><input type="url" name="jiraUrl" value="${esc(c.jiraUrl)}" placeholder="https://entreprise.atlassian.net" required></label>
    <label class="field"><span>Adresse email du compte Atlassian</span><input type="email" name="email" value="${esc(c.email)}" required></label>
    <label class="field"><span>Jeton d'API Jira ${c.tokenHint ? `(actuel : ${esc(c.tokenHint)} — laisser vide pour le conserver)` : ''}</span>
      <input type="password" name="token" autocomplete="off" ${c.id ? '' : 'required'}></label>
    <p class="small muted" style="margin-top:-6px">Créez un jeton sur <b>id.atlassian.com → Sécurité → Jetons d'API</b>. Il est chiffré sur ce poste et n'est plus jamais affiché.</p>
    <label class="field"><span>Date d'expiration du jeton (facultatif, pour être prévenu 14 jours avant)</span><input type="date" name="tokenExpiry" value="${esc(c.tokenExpiry)}"></label>`;
}
function readClientForm(f) {
  return { name: f.name.value, jiraUrl: f.jiraUrl.value, email: f.email.value, token: f.token.value, tokenExpiry: f.tokenExpiry.value };
}

async function fillSprints(ti, sprint) {
  let list = S.sprints[ti.id];
  if (!list) {
    try { list = S.sprints[ti.id] = await api('GET', '/sprints'); } catch (e) { return; }
  }
  const sel = $('#sprintSel');
  if (!sel) return;
  const kb = !!ti.kanban, label = kb ? { active: 'en cours', future: 'à venir', closed: 'terminée' } : { active: 'en cours', future: 'à venir', closed: 'terminé' };
  const opts = list.map(x => `<option value="${x.id}" ${ti.selectedSprintId === x.id ? 'selected' : ''}>${esc(x.name)} — ${label[x.state] || x.state}${x.start ? ' (' + fmtShort(x.start) + ' → ' + fmtShort(x.end) + ')' : ''}</option>`).join('');
  sel.innerHTML = `<option value="0" ${ti.selectedSprintId === 0 ? 'selected' : ''}>${kb ? 'Période en cours (auto)' : 'Sprint actif (auto)'}${ti.selectedSprintId === 0 && sprint ? ' : ' + esc(sprint.name) : ''}</option>${opts}`;
}

function renderNoTeam() {
  const c = S.state.client;
  $('#app').innerHTML = `<div class="center"><div class="card" style="width:min(520px,100%)">
    <h2 class="brandline" style="margin-bottom:6px"><img class="logo" src="logo.svg" alt=""> ${esc(c.name)}</h2>
    <p class="muted">Connecté au Jira du client. Choisissez maintenant l'équipe (board Scrum ou Kanban) à suivre.</p>
    ${(S.state.warnings || []).map(w => `<div class="banner">⚠️ ${esc(w)}</div>`).join('')}
    <div class="row"><button class="btn primary big" id="pickTeam">Choisir l'équipe</button>
    ${(S.state.clients || []).length > 1 ? '<button class="btn" id="otherClient">Changer de client</button>' : ''}</div>
  </div></div>`;
  $('#pickTeam').addEventListener('click', () => chooseBoard(c.id));
  $('#otherClient')?.addEventListener('click', () => { S.state.client = null; renderOnboarding(); });
}

function renderOnboarding() {
  const has = (S.state.clients || []).length > 0;
  $('#app').innerHTML = `<div class="center"><form class="card" id="cf" style="width:min(560px,100%)">
    <h2 class="brandline" style="margin-bottom:6px"><img class="logo" src="logo.svg" alt=""> ${has ? 'Choisir un client' : 'Premier client'}</h2>
    ${has ? `<div class="row" style="margin-bottom:16px">${S.state.clients.map(c => `<button type="button" class="btn" data-act="${c.id}">${esc(c.name)}</button>`).join('')}</div><h3 style="margin-bottom:10px">ou créer un nouveau client</h3>` :
      '<p class="muted">Renseignez la connexion Jira du client. L\'outil testera la connexion puis vous proposera ses boards.</p>'}
    ${clientFormFields()}
    <button class="btn primary big" style="width:100%">Tester la connexion et continuer</button>
    ${has ? '' : '<p class="muted small" style="margin:14px 0 0;text-align:center">Vous utilisez déjà Halo sur un autre poste ? <button type="button" class="btn link" id="pcStart">Reprendre mes données depuis le dossier synchronisé</button></p>'}
  </form></div>`;
  $('#pcStart')?.addEventListener('click', postesStartBox);
  $$('[data-act]').forEach(b => b.addEventListener('click', () => run(async () => { await api('POST', `/clients/${b.dataset.act}/activate`); await load(); })));
  const f = $('#cf');
  f.addEventListener('submit', e => {
    e.preventDefault();
    const btn = $('button.primary', f);
    btn.disabled = true; btn.textContent = '⏳ Test de la connexion…';
    run(async () => {
      try {
        const r = await api('POST', '/clients', readClientForm(f));
        toast(`Connecté à Jira en tant que ${r.connectedAs}.`);
        await load();
        chooseBoard(r.id);
      } finally { btn.disabled = false; btn.textContent = 'Tester la connexion et continuer'; }
    });
  });
}

async function chooseBoard(clientId) {
  const m = modal(`<h2>Choisir l'équipe</h2><p class="muted">⏳ Chargement des boards…</p>`);
  let boards;
  try { boards = await api('GET', `/clients/${clientId}/boards`); } catch (e) { m.close(); return toast(e.message, true); }
  if (!boards.length) { m.close(); return toast('Aucun board accessible avec ce compte.', true); }
  $('.modal', m.el).innerHTML = `<h2>Choisir l'équipe (board Jira)</h2>
    <label class="field"><span>Filtrer</span><input type="text" id="bf" placeholder="Nom du board…"></label>
    <select id="bs" size="10" style="height:auto">${boards.map(b => `<option value="${b.id}">${esc(b.name)} (#${b.id})${b.type === 'kanban' ? ' · Kanban' : ''}</option>`).join('')}</select>
    <label class="field"><span>Étiquette Jira de l'équipe</span><input type="text" id="blabel" autocomplete="off" required placeholder="ex. equipe-alpha" aria-describedby="blabelHelp"></label>
    <div id="bsug" class="row" style="flex-wrap:wrap" aria-live="polite"></div>
    <p class="muted small" id="blabelHelp">Seuls les tickets portant cette étiquette seront suivis. Sans espace ; une même étiquette ne peut servir qu'à une équipe de ce client.</p>
    <label class="field"><span>Nom de l'équipe (facultatif)</span><input type="text" id="bname" autocomplete="off" placeholder="Par défaut : nom du board"></label>
    <div class="actions"><button class="btn" data-close>Plus tard</button><button class="btn primary" id="bok">Suivre cette équipe</button></div>`;
  $$('[data-close]', m.el).forEach(b => b.addEventListener('click', m.close));
  const sel = $('#bs', m.el);
  sel.selectedIndex = 0;
  $('#bf', m.el).focus();
  $('#bf', m.el).addEventListener('input', e => {
    const q = e.target.value.toLowerCase();
    $$('option', sel).forEach(o => { o.hidden = !o.textContent.toLowerCase().includes(q); });
  });
  // Étiquettes les plus fréquentes du sprint actif du board choisi : à cliquer plutôt que deviner ou mal orthographier. Facultatif.
  let sugFor = '';
  const suggest = async () => {
    const id = sel.value;
    if (!id || id === sugFor) return;
    sugFor = id;
    const box = $('#bsug', m.el);
    box.innerHTML = '';
    let list = [];
    try { list = await api('GET', `/clients/${clientId}/labels?board=${encodeURIComponent(id)}`); } catch (e) { sugFor = ''; return; }   // nouvel essai au prochain choix de ce board
    if (sel.value !== id || !box.isConnected) return;   // un autre board a été choisi pendant la lecture
    box.innerHTML = list.length ? `<span class="muted small">Étiquettes du sprint actif :</span>${list.map(x => `<button type="button" class="btn small" data-sug="${esc(x.label)}" title="${x.count} ticket${x.count > 1 ? 's' : ''}">${esc(x.label)} <span class="muted">(${x.count})</span></button>`).join('')}` : '';
    $$('[data-sug]', box).forEach(b => b.addEventListener('click', () => { const i = $('#blabel', m.el); i.value = b.dataset.sug; i.focus(); }));
  };
  sel.addEventListener('change', suggest);
  suggest();
  $('#bok', m.el).addEventListener('click', () => run(async () => {
    const b = boards.find(x => String(x.id) === sel.value);
    if (!b) return toast('Choisissez un board.', true);
    const label = $('#blabel', m.el).value.trim();
    if (!label) { $('#blabel', m.el).focus(); return toast('Saisissez l\'étiquette Jira de l\'équipe.', true); }
    if (/\s/.test(label)) { $('#blabel', m.el).focus(); return toast('L\'étiquette ne doit pas contenir d\'espace.', true); }
    await api('POST', `/clients/${clientId}/teams`, { boardId: b.id, boardName: b.name, boardType: b.type || '', label, name: $('#bname', m.el).value.trim() });
    m.close();
    S.historySprint = null;
    await load();
    await doSync(false);
  }));
}

