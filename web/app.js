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
  if (st.recovery) return renderRecovery(st.recovery);
  showReadOnlyBanner(st.readOnly);
  if (!st.authenticated) return renderAuth();
  await load();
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
    ${teamSwitchHTML(c, a)}
    <nav class="tabs" aria-label="Sections">
      <button data-v="home" class="cfg">Accueil</button>
      <button data-v="daily">Daily</button>
      <button data-v="retro" class="cfg">Rétrospective</button>
      <button data-v="history" class="cfg">Historique</button>
      <button data-v="settings" class="cfg">Paramètres</button>
    </nav>
    <span class="spacer"></span>
    <div class="actions">
      <span class="sep cfg" aria-hidden="true"></span>
      ${postesPillHTML()}
      <button class="btn ghost icon cfg" id="paletteBtn" title="Palette de commandes (Ctrl+K)" aria-label="Ouvrir la palette de commandes (Ctrl+K)" aria-haspopup="dialog">${ico('search')}</button>
      <button class="btn ghost cfg" id="syncBtn" title="Synchroniser avec Jira (${a.lastSync && !a.lastSync.startsWith('0001') ? 'dernière synchro à ' + new Date(a.lastSync).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : 'jamais synchronisé'}${S.state.syncMinutes ? ', automatique toutes les ' + S.state.syncMinutes + ' min' : ', synchro automatique désactivée'})">${ico('sync')}<span class="sync-at">${a.lastSync && !a.lastSync.startsWith('0001') ? new Date(a.lastSync).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : 'jamais'}</span></button>
      <button class="btn ghost icon cfg" id="themeBtn" title="Thème : ${THEMES[theme()].label} (cliquez pour changer ; Auto suit le système)" aria-label="Thème : ${THEMES[theme()].label}">${ico(THEMES[theme()].icon)}</button>
      <button class="btn ghost icon cfg" id="aboutBtn" title="À propos de Halo" aria-label="À propos de Halo">${ico('info')}</button>
      <button class="btn ghost icon cfg" id="quitBtn" title="Arrêter l'outil" aria-label="Quitter">${ico('power')}</button>
    </div>
  </header>
  ${DAILY_VIEWS.some(v => v.k === S.view) ? subtabsHTML('Daily', DAILY_VIEWS.map(v => [v.k, v.label, v.k === 'impediments' ? openImpediments(a) : 0]), S.view, 'sv', '', `${S.presenting ? echelleHTML() : ''}<button class="btn" id="presentBtn">${ico(S.presenting ? 'exitPresent' : 'present')}${S.presenting ? 'Quitter la présentation' : 'Présentation'}</button>${S.presenting ? '' : `<button class="btn primary" id="photoBtn" ${S.state.weekend ? 'disabled title="Les photos se prennent du lundi au vendredi"' : ''}>${ico(a.photoToday ? 'check' : 'camera')}Photo du jour</button>`}`) : ''}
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
  teamSwitchBind();
  $('#paletteBtn').addEventListener('click', () => paletteShow());
  $('#syncBtn').addEventListener('click', () => doSync(false));
  $('#presentBtn')?.addEventListener('click', togglePresent);
  $$('.echelle button[data-echelle]').forEach(btn => btn.addEventListener('click', () => { appliquerEchelle(btn.dataset.echelle); render(); $(`.echelle button[data-echelle="${echellePresentation()}"]`)?.focus(); }));
  $('#photoBtn')?.addEventListener('click', takePhoto);
  $('#themeBtn').addEventListener('click', () => { savePref('theme', THEMES[theme()].next); applyTheme(); render(); }); // redessine : les graphiques lisent les couleurs à l'affichage
  $('#aboutBtn').addEventListener('click', aboutModal);
  $('#quitBtn').addEventListener('click', quitApp);
  ({ home: renderHome, teams: renderTeams, board: renderBoard, team: renderTeam, objectives: renderObjectives, impediments: renderImpediments, history: renderHistory, retro: () => renderHistory('retro'), settings: renderSettings })[S.view]();
  postesBindPill();
}

window.addEventListener('resize', () => { const t = $('header.top'); if (t) document.documentElement.style.setProperty('--top-h', t.offsetHeight + 'px'); });

// Sélecteur d'échelle du mode présentation (#149) : trois boutons à bascule, utilisables au clavier.
function echelleHTML() {
  return `<span class="echelle" role="group" aria-label="Échelle du texte">${ECHELLES.map(e => `<button class="btn" data-echelle="${e}" aria-pressed="${e === echellePresentation()}" title="Afficher à ${e} %">${e} %</button>`).join('')}</span>`;
}

function togglePresent() {
  S.presenting = !S.presenting;
  if (S.presenting && !DAILY_VIEWS.some(v => v.k === S.view)) S.view = S.lastDaily; // la présentation s'ouvre sur le daily, sous-menus visibles
  if (S.presenting) appliquerEchelle();   // l'échelle mémorisée sur ce poste
  document.body.classList.toggle('presenting', S.presenting);
  if (S.presenting && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
  if (!S.presenting && document.fullscreenElement) document.exitFullscreen().catch(() => {});
  render();
}
// Échap quitte la présentation, plein écran ou non (en plein écran, le navigateur consomme Échap : fullscreenchange prend le relais). Une fenêtre ouverte ou une saisie gardent Échap.
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || !S.presenting || e.defaultPrevented || document.querySelector('.overlay')) return;
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName)) return;
  togglePresent();
});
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

// ---------- Palette de commandes : navigation et actions générales (voir palette.js) ----------
function goView(v) { S.view = v; render(); }
paletteRegister(() => {
  const a = active(), c = a.client, G = 'Aller à';
  return [
    { id: 'go-home', label: 'Accueil', group: G, keys: 'g a', run: () => goView('home') },
    ...((c.teams || []).length > 1 ? [{ id: 'go-teams', label: 'Vue d’ensemble des équipes', group: G, keys: 'g e', run: () => goView('teams') }] : []),
    { id: 'go-daily', label: 'Daily', group: G, keys: 'g d', keywords: 'tableau sujets', run: () => goView(S.lastDaily) },
    ...DAILY_VIEWS.map(v => ({ id: 'go-' + v.k, label: 'Daily : ' + v.label, group: G, run: () => goView(v.k) })),
    { id: 'go-retro', label: 'Rétrospective', group: G, keys: 'g r', keywords: 'retro bilan atelier', run: () => goView('retro') },
    { id: 'go-history', label: 'Historique', group: G, keys: 'g h', keywords: 'sprints tendances', run: () => goView('history') },
    { id: 'go-trends', label: 'Historique : Tendances', group: G, run: () => { S.histTab = 'trends'; savePref('histTab', 'trends'); goView('history'); } },
    { id: 'go-settings', label: 'Paramètres', group: G, keys: 'g p', keywords: 'membres sauvegardes jira', run: () => goView('settings') },
    { id: 'sync', label: 'Synchroniser avec Jira', group: 'Action', keywords: 'rafraichir actualiser', run: () => doSync(false) },
    { id: 'theme', label: 'Changer de thème (clair, sombre, auto)', group: 'Action', run: () => $('#themeBtn').click() },
    { id: 'about', label: 'À propos de Halo', group: 'Action', keywords: 'version', run: aboutModal },
  ];
});
paletteInit();
boot().catch(e => toast(e.message, true));
