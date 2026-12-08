'use strict';

// Sous-onglets de l'onglet « Daily » : ce qui sert pendant le daily (et seul visible en mode présentation).
const DAILY_VIEWS = [{ k: 'board', label: 'Tableau' }, { k: 'objectives', label: 'Objectifs' }, { k: 'impediments', label: 'Impediments' }, { k: 'team', label: 'Météo équipe' }];
const S = { state: null, view: 'home', lastDaily: ['board', 'objectives', 'impediments', 'team'].includes(pref('dailyView', 'board')) ? pref('dailyView', 'board') : 'board', presenting: false, showClosed: false, showOut: false, filter: '', statusFilter: '', group: pref('groupe', '') === '1', byEpic: pref('parEpic', '1') === '1', typeFilter: pref('typeFilter', ''), sort: pref('tri', 'jira'), missingMembers: [], historySprint: null, histTab: pref('histTab', 'sprint') === 'trends' ? 'trends' : 'sprint', sprints: {}, synced: false };

async function api(method, path, body) {
  const r = await fetch('/api' + path, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data = null;
  if ((r.headers.get('content-type') || '').includes('json')) data = await r.json();
  if (r.status === 401 && path !== '/login' && !path.startsWith('/password')) {
    S.state = null;
    renderAuth();
    throw new Error(data?.error || 'Session expirée');
  }
  if (!r.ok) { const e = new Error(data?.error || `Erreur ${r.status}`); e.status = r.status; throw e; }
  return data;
}


// Fenêtre « À propos » : qui a conçu l'outil, version, origine de l'idée.
function aboutModal() {
  modal(`<div class="about"><img class="logo" src="logo.svg" alt="" width="56" height="56">
    <h2>Halo</h2><p class="muted">Le compagnon du Scrum Master</p>
    <dl><dt>Conçu et développé par</dt><dd>Jérémy Synakowski</dd>
      ${S.state.version ? `<dt>Version</dt><dd>${esc(S.state.version)}</dd>` : ''}</dl>
    <details class="about-more"><summary>Pourquoi Halo ?</summary>
      <p>Un halo, c’est la lumière autour d’un astre : elle ne remplace rien, elle fait voir ce qui est déjà là. Halo veut faire de même pour une équipe : éclairer le sprint, la météo de chacun, les sujets qui coincent, pour que la conversation porte sur l’essentiel.</p>
      <p>Il prépare le terrain pour que le Scrum Master garde du temps pour ce qui compte : l’écoute, le dialogue, l’accompagnement. Le Scrum Master pilote ; les décisions restent à l’équipe.</p></details>
    <details class="about-more"><summary>Que fait Halo ?</summary>
      <ul><li><b>Daily</b> : tableau du sprint synchronisé avec Jira, météo de l’équipe, photo du jour, mode présentation.</li>
        <li><b>Suivi</b> : objectifs, impediments avec leur âge, actions de rétrospective suivies d’un sprint à l’autre.</li>
        <li><b>Rétrospective</b> : chiffres du sprint (story points, burndown, vélocité), ateliers animés pas à pas, collecte, regroupement et vote.</li>
        <li><b>Séance partagée</b> : chaque participant rejoint depuis son poste pour saisir sa météo, ses post-its anonymes, ses votes et son ROTI.</li>
        <li><b>Historique</b> : comparaison des sprints et tendances de l’équipe.</li>
        <li><b>Supports</b> : bilan de sprint à composer et à exporter en PDF.</li></ul></details>
    <div class="actions"><button class="btn primary" data-close>Fermer</button></div></div>`);
}


// ---------- Démarrage et authentification ----------
async function boot() {
  const st = await api('GET', '/status');
  if (!st.authenticated) return renderAuth();
  await load();
}

function renderAuth() {
  document.body.classList.remove('presenting');
  $('#app').innerHTML = `<div class="center"><form class="card auth" id="authForm">
    <h1 class="brandline"><img class="logo" src="logo.svg" alt=""> Halo</h1>
    <p class="muted small">L'outil compagnon du Scrum Master</p>
    <p class="muted">Connectez-vous pour continuer.</p>
    <label class="field"><span>Mot de passe</span><input type="password" name="pw" autocomplete="current-password" required></label>
    <button class="btn primary big" style="width:100%">Se connecter</button>
  </form></div>`;
  const f = $('#authForm');
  f.pw.focus();
  f.addEventListener('submit', e => {
    e.preventDefault();
    run(async () => { await api('POST', '/login', { password: f.pw.value }); await load(); });
  });
}

function passwordModal() {
  const on = S.state.passwordEnabled;
  const m = modal(`<h2>${on ? 'Changer le mot de passe' : 'Protéger l\'outil par un mot de passe'}</h2><form id="pwf">
    ${on ? '<label class="field"><span>Mot de passe actuel</span><input type="password" name="cur" autocomplete="current-password" required></label>' : ''}
    <label class="field"><span>${on ? 'Nouveau mot de passe' : 'Mot de passe'} (8 caractères minimum)</span><input type="password" name="pw" autocomplete="new-password" required minlength="8"></label>
    <label class="field"><span>Confirmer le mot de passe</span><input type="password" name="pw2" autocomplete="new-password" required></label>
    <div class="actions"><button type="button" class="btn" data-close>Annuler</button><button class="btn primary">${on ? 'Changer' : 'Activer'}</button></div></form>`);
  const f = $('#pwf', m.el);
  f.pw.focus();
  f.addEventListener('submit', e => {
    e.preventDefault();
    if (f.pw.value !== f.pw2.value) return toast('Les deux mots de passe ne correspondent pas.', true);
    run(async () => { await api('PUT', '/password', { password: f.pw.value, current: f.cur?.value }); m.close(); toast(on ? 'Mot de passe changé.' : 'Mot de passe activé.'); await load(); });
  });
}

function disablePasswordModal() {
  const m = modal(`<h2>Désactiver le mot de passe</h2><form id="pwd">
    <p class="muted small">L'outil s'ouvrira sans connexion. Saisissez le mot de passe actuel pour confirmer.</p>
    <label class="field"><span>Mot de passe actuel</span><input type="password" name="cur" autocomplete="current-password" required></label>
    <div class="actions"><button type="button" class="btn" data-close>Annuler</button><button class="btn danger">Désactiver</button></div></form>`);
  const f = $('#pwd', m.el);
  f.cur.focus();
  f.addEventListener('submit', e => {
    e.preventDefault();
    run(async () => { await api('POST', '/password/disable', { current: f.cur.value }); m.close(); toast('Mot de passe désactivé.'); await load(); });
  });
}

// Reconstruit la page en gardant la position de défilement (rafraîchissement automatique, synchro Jira) : sans cela, la page
// remontait en haut à chaque rafraîchissement.
function renderKeepScroll() {
  const x = window.scrollX, y = window.scrollY;
  render();
  window.scrollTo(x, y);
  requestAnimationFrame(() => window.scrollTo(x, y));
}

async function load(keepScroll) {
  S.state = await api('GET', '/state');
  if (keepScroll) renderKeepScroll(); else render();
  if (!S.synced && active()) { S.synced = true; doSync(true); }
}

// Rafraîchit l'affichage chaque minute (la synchronisation Jira automatique tourne côté serveur),
// sauf pendant une saisie ou quand une fenêtre est ouverte.
setInterval(() => {
  if (!S.state || !active() || document.hidden) return;
  if (document.querySelector('.overlay, .personal-overlay')) return;
  const el = document.activeElement;
  if (el && ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)) return;
  if (S.view === 'history' || S.view === 'retro') return;
  api('GET', '/state').then(st => { S.state = st; renderKeepScroll(); }).catch(() => {});
}, 60000);
async function refresh() { await run(load); }

// ---------- Structure générale ----------
function active() { return S.state && S.state.active; }
// Équipe suivie en Kanban (board sans sprints) : périodes de N semaines à la place des sprints.
const isKanban = () => !!(active() && active().teamInfo && active().teamInfo.kanban);
const openImpediments = a => (a.impediments || []).filter(x => !x.resolvedAt).length;

function render() {
  if (!S.state.client) return renderOnboarding();
  const a = active();
  if (!a) return renderNoTeam();
  const c = a.client;
  $('#app').innerHTML = `
  <header class="top">
    <span class="brand brandline"><img class="logo" src="logo.svg" alt=""> Halo</span>
    <nav class="tabs" aria-label="Sections">
      <button data-v="home" class="cfg">Accueil</button>
      ${(c.teams || []).length > 1 ? '<button data-v="teams" class="cfg">Équipes</button>' : ''}
      <button data-v="daily">Daily</button>
      <button data-v="retro" class="cfg">Rétrospective</button>
      <button data-v="history" class="cfg">Historique</button>
      <button data-v="settings" class="cfg">Paramètres</button>
    </nav>
    <span class="spacer"></span>
    <div class="actions">
      <span class="sep cfg" aria-hidden="true"></span>
      ${postesPillHTML()}
      <button class="btn ghost cfg" id="syncBtn" title="Synchroniser avec Jira (${a.lastSync && !a.lastSync.startsWith('0001') ? 'dernière synchro à ' + new Date(a.lastSync).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : 'jamais synchronisé'}${S.state.syncMinutes ? ', automatique toutes les ' + S.state.syncMinutes + ' min' : ', synchro automatique désactivée'})">${ico('sync')}<span class="sync-at">${a.lastSync && !a.lastSync.startsWith('0001') ? new Date(a.lastSync).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : 'jamais'}</span></button>
      <button class="btn ghost icon cfg" id="themeBtn" title="Thème : ${THEMES[theme()].label} (cliquez pour changer ; Auto suit le système)" aria-label="Thème : ${THEMES[theme()].label}">${ico(THEMES[theme()].icon)}</button>
      <button class="btn ghost icon cfg" id="aboutBtn" title="À propos de Halo" aria-label="À propos de Halo">${ico('info')}</button>
      <button class="btn ghost icon cfg" id="quitBtn" title="Arrêter l'outil" aria-label="Quitter">${ico('power')}</button>
    </div>
  </header>
  ${DAILY_VIEWS.some(v => v.k === S.view) ? subtabsHTML('Daily', DAILY_VIEWS.map(v => [v.k, v.label, v.k === 'impediments' ? openImpediments(a) : 0]), S.view, 'sv', '', `<button class="btn" id="presentBtn">${ico(S.presenting ? 'exitPresent' : 'present')}${S.presenting ? 'Quitter la présentation' : 'Présentation'}</button><button class="btn primary" id="photoBtn" ${S.state.weekend ? 'disabled title="Les photos se prennent du lundi au vendredi"' : ''}>${ico(a.photoToday ? 'check' : 'camera')}Photo du jour</button>`) : ''}
  ${S.view === 'history' ? subtabsHTML('Historique', [['sprint', 'Par sprint', 0], ['trends', 'Tendances', 0]], S.histTab, 'ht') : ''}
  ${S.view === 'retro' ? subtabsHTML('Rétrospective', RETRO_TABS.map(([k, l]) => [k, l, 0]), retroTab(), 't', 'retroSubtabs') : ''}
  <main id="main"></main>`;
  if (S.view === 'teams' && (c.teams || []).length < 2) S.view = 'home';   // une seule équipe : pas de vue d'ensemble
  const topEl = $('header.top'); if (topEl) document.documentElement.style.setProperty('--top-h', topEl.offsetHeight + 'px'); // en-tête des colonnes collé sous l'en-tête
  if (S.presenting && !DAILY_VIEWS.some(v => v.k === S.view)) S.view = S.lastDaily;
  if (DAILY_VIEWS.some(v => v.k === S.view)) { S.lastDaily = S.view; savePref('dailyView', S.view); }
  $$('nav.tabs button').forEach(b => {
    const cur = b.dataset.v === S.view || (b.dataset.v === 'daily' && DAILY_VIEWS.some(v => v.k === S.view));
    b.classList.toggle('on', cur);
    if (cur) b.setAttribute('aria-current', 'page');
    b.addEventListener('click', () => { S.view = b.dataset.v === 'daily' ? S.lastDaily : b.dataset.v; render(); });
  });
  $$('nav.subtabs button[data-ht]').forEach(b => b.addEventListener('click', () => { S.histTab = b.dataset.ht; savePref('histTab', S.histTab); render(); }));
  $$('nav.subtabs button[data-sv]').forEach(b => b.addEventListener('click', () => { S.view = b.dataset.sv; render(); }));
  $('#syncBtn').addEventListener('click', () => doSync(false));
  $('#presentBtn')?.addEventListener('click', togglePresent);
  $('#photoBtn')?.addEventListener('click', takePhoto);
  $('#themeBtn').addEventListener('click', () => { savePref('theme', THEMES[theme()].next); applyTheme(); render(); }); // redessine : les graphiques lisent les couleurs à l'affichage
  $('#aboutBtn').addEventListener('click', aboutModal);
  $('#quitBtn').addEventListener('click', quitApp);
  ({ home: renderHome, teams: renderTeams, board: renderBoard, team: renderTeam, objectives: renderObjectives, impediments: renderImpediments, history: renderHistory, retro: () => renderHistory('retro'), settings: renderSettings })[S.view]();
  postesBindPill();
}

window.addEventListener('resize', () => { const t = $('header.top'); if (t) document.documentElement.style.setProperty('--top-h', t.offsetHeight + 'px'); });

function togglePresent() {
  S.presenting = !S.presenting;
  if (S.presenting && !DAILY_VIEWS.some(v => v.k === S.view)) S.view = S.lastDaily; // la présentation s'ouvre sur le daily, sous-menus visibles
  document.body.classList.toggle('presenting', S.presenting);
  if (S.presenting && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
  if (!S.presenting && document.fullscreenElement) document.exitFullscreen().catch(() => {});
  render();
}
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && S.presenting) togglePresent(); });

async function doSync(quiet) {
  const btn = $('#syncBtn');
  if (btn) { btn.disabled = true; btn.classList.add('busy'); btn.innerHTML = `${ico('sync')}<span class="sync-at">Synchro…</span>`; }
  try {
    const r = await api('POST', '/sync');
    S.missingMembers = r.missingMembers || [];
    if (!quiet) { toast('Synchronisation Jira terminée.'); delete S.sprints[active()?.teamInfo?.id]; }
    if (S.missingMembers.length) toast(`${S.missingMembers.length} personne(s) du sprint ne sont pas dans la liste des membres : voir Paramètres.`);
  } catch (e) { toast(e.message, true); }
  await run(() => load(true));
}

async function quitApp() {
  if (!await confirmBox('Quitter Halo', 'L\'outil va s\'arrêter. Relancez l\'exécutable pour le rouvrir.', 'Quitter')) return;
  // Le serveur s'arrête : on réutilise le logo déjà chargé, il ne pourrait plus être téléchargé.
  const logo = $('.logo');
  await run(() => api('POST', '/quit'));
  $('#app').innerHTML = '<div class="center"><div class="card auth"><h1 class="brandline"> À bientôt !</h1><p class="muted">Halo est arrêté. Vous pouvez fermer cet onglet.</p></div></div>';
  if (logo) $('#app h1').prepend(logo);
}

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
    <div class="actions"><button class="btn" data-close>Plus tard</button><button class="btn primary" id="bok">Suivre cette équipe</button></div>`;
  $$('[data-close]', m.el).forEach(b => b.addEventListener('click', m.close));
  const sel = $('#bs', m.el);
  sel.selectedIndex = 0;
  $('#bf', m.el).focus();
  $('#bf', m.el).addEventListener('input', e => {
    const q = e.target.value.toLowerCase();
    $$('option', sel).forEach(o => { o.hidden = !o.textContent.toLowerCase().includes(q); });
  });
  $('#bok', m.el).addEventListener('click', () => run(async () => {
    const b = boards.find(x => String(x.id) === sel.value);
    if (!b) return toast('Choisissez un board.', true);
    await api('POST', `/clients/${clientId}/teams`, { boardId: b.id, boardName: b.name, boardType: b.type || '' });
    m.close();
    S.historySprint = null;
    await load();
    await doSync(false);
  }));
}

// ---------- Paramètres ----------
function renderSettings() {
  const a = active();
  const clients = S.state.clients;
  const missing = S.missingMembers.filter(n => !a.members.some(m => m.name.toLowerCase() === n.toLowerCase()));
  const kb = a.teamInfo.kanban;
  $('#main').innerHTML = `
    <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(420px,1fr))">
    <div class="card">
      <h2 style="margin-bottom:10px">Jira : client, équipe et sprint affichés</h2>
      <label class="field"><span>Client</span>
        <select id="clientSel">${clients.filter(x => !x.archived || x.id === a.client.id).map(x => `<option value="${x.id}" ${x.id === a.client.id ? 'selected' : ''}>${esc(x.name)}${x.archived ? ' (archivé)' : ''}</option>`).join('')}</select></label>
      <label class="field"><span>Équipe (board Jira)</span>
        <select id="teamSel">${a.client.teams.map(t => `<option value="${t.id}" ${t.id === a.teamInfo.id ? 'selected' : ''}>${esc(t.boardName)}</option>`).join('')}
        <option value="__add">＋ Ajouter une équipe…</option></select></label>
      <label class="field"><span>${kb ? 'Période affichée' : 'Sprint affiché'}</span>
        <select id="sprintSel"><option value="0" ${a.teamInfo.selectedSprintId === 0 ? 'selected' : ''}>${kb ? 'Période en cours (auto)' : 'Sprint actif (auto)'}${a.teamInfo.selectedSprintId === 0 && a.sprint ? ' : ' + esc(a.sprint.name) : ''}</option>
        ${a.teamInfo.selectedSprintId !== 0 && a.sprint ? `<option value="${a.sprint.id}" selected>${esc(a.sprint.name)}</option>` : ''}</select></label>
      <p class="muted small">${a.sprint ? `${esc(a.sprint.name)} : fin le ${fmtDate(a.sprint.end)}${a.sprint.state === 'closed' ? (kb ? ' (terminée)' : ' (terminé)') : a.sprint.state === 'future' ? ' (à venir)' : ''}.` : 'Aucun sprint actif.'}</p>
      <h3 style="margin:16px 0 6px">Équipe en Kanban</h3>
      <label class="row small"><input type="checkbox" id="kbOn" ${kb ? 'checked' : ''}> Suivre cette équipe sans sprints, par périodes</label>
      ${kb ? `<div class="row" style="margin-top:8px"><label class="field" style="margin:0"><span>Durée d'une période</span>
          <select id="kbWeeks">${[1, 2, 3, 4, 6].map(n => `<option value="${n}" ${kb.weeks === n ? 'selected' : ''}>${n} semaine${n > 1 ? 's' : ''}</option>`).join('')}</select></label>
        <label class="field" style="margin:0"><span>Début de la première période</span><input type="date" id="kbStart" value="${esc(kb.start)}"></label></div>` : ''}
      <p class="muted small">${kb ? 'Le tableau montre tous les tickets non terminés du board, backlog compris, et ceux terminés pendant la période. Chaque période range les photos, les rétrospectives et les tendances comme un sprint. À la place du burndown et de la vélocité : le débit (tickets terminés par semaine).'
        : 'Pour un board Kanban ou un projet sans sprints. Un board sans sprints est reconnu tout seul à la synchronisation.'}</p>
    </div>
    <div class="card">
      <div class="row" style="margin-bottom:10px"><h2>Profils client</h2><span class="spacer"></span><button class="btn primary" id="newClient">${ico('plus')}Nouveau client</button></div>
      ${clients.map(c => `<div class="card" style="margin-bottom:10px;box-shadow:none">
        <div class="row"><b>${esc(c.name)}</b>${c.id === a.client.id ? '<span class="chip">Actif</span>' : ''}${c.archived ? '<span class="chip">Archivé</span>' : ''}</div>
        <div class="small muted">${esc(c.jiraUrl)} · ${esc(c.email)} · jeton ${esc(c.tokenHint || 'aucun')}${c.tokenExpiry ? ` (expire le ${fmtDate(c.tokenExpiry)})` : ''}</div>
        <div class="small" style="margin-top:6px">Équipes : ${c.teams.length ? c.teams.map(t => `<span class="chip">👥 ${esc(t.boardName)}${c.id === a.client.id ? ` <button class="btn link small" data-delteam="${t.id}" title="Retirer cette équipe" aria-label="Retirer ${esc(t.boardName)}">${ico('x')}</button>` : ''}</span>`).join(' ') : '<span class="muted">aucune</span>'}</div>
        <div class="row" style="margin-top:8px">
          ${c.id !== a.client.id ? `<button class="btn" data-activate="${c.id}">Activer</button>` : ''}
          <button class="btn" data-edit="${c.id}">Modifier</button>
          ${c.archived ? '' : `<button class="btn" data-board="${c.id}">${ico('plus')}Équipe</button><button class="btn" data-archive="${c.id}">Archiver</button>`}
          <button class="btn danger" data-delete="${c.id}">Supprimer</button>
        </div></div>`).join('')}
    </div>
    <div class="card">
      <h2 style="margin-bottom:10px">Membres — ${esc(a.teamInfo.boardName)}</h2>
      ${missing.length ? `<div class="banner">Présents dans le sprint Jira mais pas dans la liste : ${missing.map(n => `<button class="btn link" data-addm="${esc(n)}">＋ ${esc(n)}</button>`).join(' ')}</div>` : ''}
      <form id="am" class="row" style="margin-bottom:12px"><input type="text" name="name" placeholder="Nom du membre" required style="flex:1"><button class="btn">Ajouter</button></form>
      ${a.members.length ? `<table class="subjects"><tbody>${a.members.map(m => `<tr>
        <td><input class="inline" data-rename="${m.id}" value="${esc(m.name)}" aria-label="Nom"></td>
        <td style="width:140px"><label class="row small"><input type="checkbox" data-activem="${m.id}" ${m.active ? 'checked' : ''}> Actif</label></td></tr>`).join('')}</tbody></table>` : '<p class="muted">Aucun membre.</p>'}
    </div>
    <div class="card">
      <h2 style="margin-bottom:10px">Synchronisation Jira</h2>
      <label class="field"><span>Synchronisation automatique de l'équipe affichée (tant que l'outil est ouvert)</span>
        <select id="syncMin">${[0, 5, 10, 15, 30, 60].map(n => `<option value="${n}" ${S.state.syncMinutes === n ? 'selected' : ''}>${n ? 'Toutes les ' + n + ' minutes' : 'Désactivée'}</option>`).join('')}</select></label>
      <label class="field"><span>Signaler un ticket qui n'avance plus : statut « en cours » inchangé depuis</span>
        <select id="stallDays">${[0, 2, 3, 4, 5, 7, 10].map(n => `<option value="${n}" ${S.state.stallDays === n ? 'selected' : ''}>${n ? n + ' jours ouvrés' : 'Ne pas signaler'}</option>`).join('')}</select></label>
      <p class="muted small">Une synchronisation a aussi lieu à l'ouverture, au changement d'équipe ou de sprint, et avant chaque photo du jour.</p>
      <h3 style="margin:16px 0 6px">Tickets des actions de rétrospective</h3>
      <p class="muted small">Le bouton « Ticket Jira » d'une action crée un ticket avec votre compte Jira (il faut le droit « Créer des tickets » dans le projet). L'action passe à « Faite » quand le ticket est terminé.</p>
      <div class="row"><label class="field" style="margin:0"><span>Projet (vide : celui du board)</span><input type="text" id="actProject" maxlength="20" value="${esc((a.actionJira || {}).project || '')}" placeholder="Ex. : PAY"></label>
        <label class="field" style="margin:0"><span>Type de ticket</span><input type="text" id="actType" maxlength="60" value="${esc((a.actionJira || {}).type || '')}" placeholder="Task"></label></div>
    </div>
    <div class="card">
      <h2 style="margin-bottom:10px">Signaux faibles — ${esc(a.teamInfo.boardName)}</h2>
      <p class="muted small">Halo relit l'historique des photos du jour et vous prévient, dans « À faire », de ce qui s'installe sans bruit. Réglages propres à cette équipe.</p>
      ${!a.signalThresholds ? '<p class="banner">Le serveur de Halo est d’une version antérieure : quittez Halo (⏻) puis relancez-le pour régler les signaux.</p>' : [['meteoJours', 'Sujet en brouillard ou en orage à chacun de ses derniers daily', [0, 2, 3, 4, 5, 7], n => n + ' jours de suite'],
         ['membreJours', 'Membre en orage à chacune de ses dernières météos personnelles (vous seul le voyez)', [0, 2, 3, 4, 5, 7], n => n + ' jours de suite'],
         ['objectifJours', 'Même objectif du jour repris, ou objectif de l’équipe échu', [0, 2, 3, 4, 5, 7], n => n + ' jours de suite'],
         ['deriveSeuil', 'Reste à faire au-dessus de la trajectoire idéale du sprint de plus de', [0, 10, 15, 20, 25, 30, 40, 50], n => n + ' % des points']]
        .map(([k, label, vals, fmt]) => `<label class="field"><span>${label}</span>
        <select data-sg="${k}">${vals.map(n => `<option value="${n}" ${a.signalThresholds[k] === n ? 'selected' : ''}>${n ? fmt(n) : 'Ne pas signaler'}</option>`).join('')}</select></label>`).join('')}
    </div>
    ${postesCardShell()}
    ${sauvegardesCardShell()}
    <div class="card">
      <h2 style="margin-bottom:10px">Export et session</h2>
      <p class="muted small">Toutes les données sont dans le dossier <b>meteo-equipe-donnees</b>, à côté de l'exécutable : copiez-le pour changer de poste (le jeton Jira devra être ressaisi sur un autre compte Windows).</p>
      <div class="row"><a class="btn" href="/api/export.json">${ico('download')}Export JSON</a><a class="btn" href="/api/export.csv">${ico('download')}Export CSV</a>
      <span class="spacer"></span></div>
      <h3 style="margin:16px 0 6px">Mot de passe</h3>
      <p class="muted small">${S.state.passwordEnabled ? 'Un mot de passe est demandé à chaque ouverture de l\'outil.' : 'Aucun mot de passe : l\'outil s\'ouvre directement. Activez-en un si le poste est partagé.'}</p>
      <div class="row">${S.state.passwordEnabled
        ? '<button class="btn" id="pwChange">Changer le mot de passe</button><button class="btn" id="pwOff">Désactiver</button><span class="spacer"></span><button class="btn" id="logout">Se déconnecter</button>'
        : '<button class="btn" id="pwOn">Protéger par un mot de passe</button>'}</div>
    </div>
    </div>`;

  $('#clientSel')?.addEventListener('change', e => run(async () => { await api('POST', `/clients/${e.target.value}/activate`); S.historySprint = null; await load(); doSync(true); }));
  $('#teamSel').addEventListener('change', e => {
    if (e.target.value === '__add') { e.target.value = a.teamInfo.id; return chooseBoard(a.client.id); }
    run(async () => { await api('POST', `/teams/${e.target.value}/activate`); S.historySprint = null; await load(); doSync(true); });
  });
  $('#sprintSel').addEventListener('change', e => run(async () => {
    await api('PUT', '/sprint', { sprintId: Number(e.target.value) });
    S.historySprint = null;
    await doSync(true);
  }));
  fillSprints(a.teamInfo, a.sprint);
  // Suivi Kanban : activation et cadence. Le découpage change : la liste des périodes est relue puis Jira resynchronisé.
  const setKanban = body => run(async () => {
    await api('PUT', '/kanban', body);
    delete S.sprints[a.teamInfo.id];
    S.historySprint = null;
    await load();
    await doSync(true);
  });
  $('#kbOn').addEventListener('change', e => setKanban(e.target.checked ? {} : { off: true }));
  $('#kbWeeks')?.addEventListener('change', e => setKanban({ weeks: Number(e.target.value) }));
  $('#kbStart')?.addEventListener('change', e => { if (e.target.value) setKanban({ start: e.target.value }); });
  $('#newClient').addEventListener('click', () => clientModal());
  $$('[data-activate]').forEach(b => b.addEventListener('click', () => run(async () => { await api('POST', `/clients/${b.dataset.activate}/activate`); await load(); doSync(true); })));
  $$('[data-edit]').forEach(b => b.addEventListener('click', () => clientModal(clients.find(c => c.id === b.dataset.edit))));
  $$('[data-board]').forEach(b => b.addEventListener('click', () => chooseBoard(b.dataset.board)));
  $$('[data-delteam]').forEach(b => b.addEventListener('click', async () => {
    const t = a.client.teams.find(x => x.id === b.dataset.delteam);
    if (await confirmBox('Retirer l\'équipe', `Les sujets, membres, photos et l'historique de <b>${esc(t.boardName)}</b> seront supprimés définitivement. Pensez à exporter l'historique avant.`, 'Retirer définitivement', true))
      run(async () => { await api('DELETE', `/teams/${t.id}`); await load(); });
  }));
  $('#syncMin').addEventListener('change', e => run(async () => { await api('PUT', '/settings', { syncMinutes: Number(e.target.value) }); toast('Réglage enregistré.'); await load(); }));
  document.querySelectorAll('[data-sg]').forEach(sel => sel.addEventListener('change', e => run(async () => { await api('PUT', '/signals', { [sel.dataset.sg]: Number(e.target.value) }); toast('Réglage enregistré.'); await load(); })));
  ['actProject', 'actType'].forEach(id => $('#' + id)?.addEventListener('change', e => run(async () => { await api('PUT', '/actionjira', { [id === 'actProject' ? 'project' : 'type']: e.target.value }); toast('Réglage enregistré.'); await load(); })));
  $('#stallDays').addEventListener('change', e => run(async () => { await api('PUT', '/settings', { stallDays: Number(e.target.value) }); toast('Réglage enregistré.'); await load(); }));
  $$('[data-archive]').forEach(b => b.addEventListener('click', async () => {
    if (await confirmBox('Archiver le profil', 'Le jeton d\'API sera supprimé définitivement et la synchronisation arrêtée. L\'historique reste consultable.', 'Archiver', true))
      run(async () => { await api('POST', `/clients/${b.dataset.archive}/archive`); await load(); });
  }));
  $$('[data-delete]').forEach(b => b.addEventListener('click', async () => {
    const c = clients.find(x => x.id === b.dataset.delete);
    if (await confirmBox('Supprimer le profil', `Toutes les données de <b>${esc(c.name)}</b> (sujets, photos, membres, jeton) seront supprimées définitivement. Pensez à exporter l'historique avant.`, 'Supprimer définitivement', true))
      run(async () => { await api('DELETE', `/clients/${c.id}`); await load(); });
  }));
  $('#am').addEventListener('submit', e => { e.preventDefault(); run(async () => { await api('POST', '/members', { name: e.target.name.value }); await load(); $('#am input')?.focus(); }); });
  $$('[data-addm]').forEach(b => b.addEventListener('click', () => run(async () => { await api('POST', '/members', { name: b.dataset.addm }); await load(); })));
  $$('[data-rename]').forEach(i => i.addEventListener('change', () => run(async () => { await api('PUT', `/members/${i.dataset.rename}`, { name: i.value }); await load(); })));
  $$('[data-activem]').forEach(i => i.addEventListener('change', () => run(async () => { await api('PUT', `/members/${i.dataset.activem}`, { active: i.checked }); await load(); })));
  $('#logout')?.addEventListener('click', () => run(async () => { await api('POST', '/logout'); renderAuth(); }));
  $('#pwOn')?.addEventListener('click', passwordModal);
  $('#pwChange')?.addEventListener('click', passwordModal);
  $('#pwOff')?.addEventListener('click', disablePasswordModal);
  fillPostes();
  fillSauvegardes();
}

function clientModal(c) {
  const m = modal(`<h2>${c ? 'Modifier ' + esc(c.name) : 'Nouveau client'}</h2><form id="cm">${clientFormFields(c || {})}
    <div class="actions"><button type="button" class="btn" data-close>Annuler</button><button class="btn primary">${c ? 'Enregistrer' : 'Tester et créer'}</button></div></form>`);
  $('#cm', m.el).addEventListener('submit', e => {
    e.preventDefault();
    const btn = $('button.primary', m.el);
    btn.disabled = true;
    run(async () => {
      try {
        if (c) { await api('PUT', `/clients/${c.id}`, readClientForm(e.target)); toast('Profil enregistré.'); m.close(); await load(); }
        else { const r = await api('POST', '/clients', readClientForm(e.target)); toast(`Connecté en tant que ${r.connectedAs}.`); m.close(); await load(); chooseBoard(r.id); }
      } finally { btn.disabled = false; }
    });
  });
}

boot().catch(e => toast(e.message, true));
