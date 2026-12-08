'use strict';

// Écran de connexion, création et désactivation du mot de passe.
// Utilise le socle (esc, modal, ico…) et app.js (S, api, active, load, render…) au moment des appels, jamais au chargement.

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
