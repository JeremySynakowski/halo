'use strict';
// Synchronisation entre postes (voir server/synchro.js) : Halo recopie ses données dans un dossier synchronisé par OneDrive et
// reprend, sur chaque poste, ce qui a été saisi sur un autre. Ici, seulement l'affichage :
//  - la carte « Synchronisation entre postes » des Paramètres (activer, renommer ce poste, synchroniser, désactiver, reprendre
//    une version écartée) ;
//  - une pastille dans l'en-tête, seulement quand il faut agir (conflit, erreur) ;
//  - la fenêtre de conflit : les deux postes ont modifié le même champ, le Scrum Master choisit la version à garder ;
//  - sur l'écran de démarrage d'un poste vide : « Reprendre mes données depuis un autre poste ».
// Le serveur fait tout le travail (contrôles toutes les 30 s, fusion automatique quand les modifications touchent des éléments
// différents) ; l'état arrive avec /api/state (S.state.sync) et se rafraîchit chaque minute.

const PC_WHEN = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }); };
const PC_AT = ms => (ms ? new Date(ms).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '');
function pcLine(sy) {
  if (!sy || !sy.enabled) return 'Désactivée : les données restent sur ce poste.';
  return { ok: `Activée${sy.at ? ` · dernière synchronisation à ${PC_AT(sy.at)}` : ''}.`, conflict: `Conflit : ${sy.msg}.`, err: `Erreur : ${sy.msg}` }[sy.state] || 'Activée.';
}

/* ----------------------------- En-tête ----------------------------- */
// Pastille : seulement quand il faut agir
function postesPillHTML() {
  const sy = S.state && S.state.sync;
  if (!sy || !sy.enabled || !['conflict', 'err'].includes(sy.state)) return '';
  return `<button class="btn pc-pill ${sy.state} cfg" id="postesPill" title="Synchronisation entre postes : ${esc(pcLine(sy))}">${ico('warn')}${sy.state === 'conflict' ? 'Conflit entre postes' : 'Synchro entre postes !'}</button>`;
}
function postesBindPill() {
  $('#postesPill')?.addEventListener('click', () => {
    const sy = S.state.sync;
    if (sy.state === 'conflict') return postesConflictBox();
    S.view = 'settings'; render();
  });
  // Un conflit s'affiche une fois d'office (le Scrum Master peut dire « Plus tard » : la pastille reste)
  const c = S.state && S.state.sync && S.state.sync.conflict;
  if (c && S.state.sync.state === 'conflict' && S.pcShown !== c.savedAt && !document.querySelector('.overlay')) { S.pcShown = c.savedAt; postesConflictBox(); }
}

/* ----------------------------- Conflit ----------------------------- */
function postesConflictBox() {
  const sy = S.state.sync, c = sy && sy.conflict;
  if (!c || $('#pc-conflict')) return;
  let chosen = false;
  const m = modal(`<div id="pc-conflict"><h2>${ico('warn')} Modifications sur deux postes</h2>
    <p>Le même champ a été modifié sur ce poste <b>et</b> sur le poste <b>${esc(c.who)}</b> (${esc(PC_WHEN(c.savedAt))}) depuis la dernière synchronisation : Halo ne peut pas fusionner seul.</p>
    ${c.diff.length ? `<p>Différences entre les deux versions :</p><ul>${c.diff.map(d => `<li>${esc(d)}</li>`).join('')}</ul>` : ''}
    <p class="muted small">Choisissez la version à garder. L'autre est copiée dans le dossier « conflits » du dossier synchronisé : vous pourrez la reprendre depuis Paramètres → Synchronisation entre postes. Le jeton Jira et les données lues dans Jira ne sont pas concernés.</p>
    <div class="actions"><button class="btn" data-close>Plus tard</button>
      <button class="btn" id="pcMine">Garder la version de ce poste</button>
      <button class="btn primary" id="pcTheirs">Prendre la version de ${esc(c.who)}</button></div></div>`, { onClose: () => { if (!chosen) render(); } });
  const choose = side => run(async () => {
    chosen = true;
    const r = await api('POST', '/postes/resolve', { side });
    m.close();
    toast(side === 'mine' ? `Version de ce poste gardée ; celle de ${c.who} est copiée dans « conflits/${r.copy} ».` : `Version de ${c.who} reprise ; celle de ce poste est copiée dans « conflits/${r.copy} ».`);
    await load();
  });
  $('#pcMine', m.el).addEventListener('click', () => choose('mine'));
  $('#pcTheirs', m.el).addEventListener('click', () => choose('theirs'));
}

/* ----------------------------- Paramètres ----------------------------- */
const postesCardShell = () => `<div class="card" id="postesCard"><h2 style="margin-bottom:10px">Synchronisation entre postes</h2><p class="muted">⏳ Chargement…</p></div>`;

function postesFormHTML(info, forModal = false) {
  const on = info.enabled;
  return `<label class="field"><span>Dossier synchronisé (le même sur chaque poste)</span>
      <input type="text" id="pcFolder" value="${esc(info.folder)}" placeholder="${esc(info.suggested || 'C:\\Users\\vous\\OneDrive\\Halo')}" autocomplete="off"></label>
    ${info.suggested && info.suggested !== info.folder ? `<p class="muted small" style="margin:-6px 0 10px">OneDrive détecté : <button type="button" class="btn link" id="pcSuggest">${esc(info.suggested)}</button></p>` : ''}
    <label class="field"><span>Nom de ce poste</span><input type="text" id="pcName" maxlength="60" value="${esc(info.deviceName || info.computer)}"></label>
    <div class="row"><button class="btn primary" id="pcSave">${forModal ? 'Reprendre mes données' : on ? 'Changer de dossier' : 'Activer la synchronisation'}</button>
      ${on && !forModal ? '<button class="btn" id="pcNow">Synchroniser maintenant</button><button class="btn" id="pcOff">Désactiver</button>' : ''}</div>`;
}

async function fillPostes() {
  const card = $('#postesCard');
  if (!card) return;
  let info, copies = [], journal = null;
  try {
    info = await api('GET', '/postes');
    if (info.enabled) [copies, journal] = await Promise.all([api('GET', '/postes/copies'), api('GET', `/postes/journal?limit=${S.pcJournalAll ? 500 : PC_JOURNAL_SHOWN}`)]);
  } catch (e) { card.innerHTML = `<h2>Synchronisation entre postes</h2><p class="muted">${esc(e.message)}</p>`; return; }
  const conflict = info.state === 'conflict';
  card.innerHTML = `<h2 style="margin-bottom:6px">Synchronisation entre postes</h2>
    <p class="muted small" style="margin-top:0">Vous utilisez Halo sur plusieurs postes ? Halo recopie vos données (sujets, météos, photos du jour, objectifs, actions, impediments, tour de table, réglages) dans un dossier synchronisé par OneDrive et reprend, sur chaque poste, ce qui a été saisi sur un autre ; quand les modifications portent sur des éléments différents, elles sont fusionnées toutes seules. Le jeton Jira, le mot de passe et ce qui est lu dans Jira restent propres à chaque poste (le jeton est à ressaisir sur un nouveau poste). Ne placez pas le dossier de Halo lui-même dans OneDrive.</p>
    <p class="pc-status ${info.enabled ? info.state : 'off'}" id="pcLine">${esc(pcLine(info))}${conflict ? ' <button class="btn small primary" id="pcChoose">Choisir la version à garder</button>' : ''}</p>
    ${postesFormHTML(info)}
    ${copies.length ? `<h3 style="margin:16px 0 6px">Versions écartées</h3>
      <p class="muted small" style="margin:0 0 6px">Copies gardées dans le dossier « conflits » : reprendre l'une d'elles remplace les données de ce poste (la version actuelle est d'abord sauvegardée).</p>
      <ul class="pc-copies">${copies.map(c => `<li><span>${esc(PC_WHEN(c.savedAt))} · ${esc(c.device)}</span><button class="btn small" data-restore="${esc(c.name)}">Reprendre</button></li>`).join('')}</ul>` : ''}
    ${journal ? pcJournalHTML(journal) : ''}`;
  $('#pcJournalMore')?.addEventListener('click', () => { S.pcJournalAll = !S.pcJournalAll; fillPostes(); });
  $('#pcChoose')?.addEventListener('click', postesConflictBox);
  $('#pcSuggest')?.addEventListener('click', () => { $('#pcFolder').value = info.suggested; });
  $('#pcSave').addEventListener('click', () => run(async () => {
    const r = await api('POST', '/postes/config', { folder: $('#pcFolder').value, deviceName: $('#pcName').value });
    toast(r.state === 'conflict' ? 'Synchronisation activée : un conflit est à résoudre.' : 'Synchronisation entre postes activée.');
    await load();
  }));
  $('#pcName').addEventListener('change', e => { if (info.enabled) run(async () => { await api('POST', '/postes/rename', { name: e.target.value }); toast('Nom du poste enregistré.'); }); });
  $('#pcNow')?.addEventListener('click', () => run(async () => {
    const r = await api('POST', '/postes/now');
    toast(r.state === 'ok' ? 'Synchronisation terminée.' : pcLine(r), r.state === 'err');
    await load();
  }));
  $('#pcOff')?.addEventListener('click', async () => {
    if (await confirmBox('Désactiver la synchronisation', 'Les données restent sur ce poste, mais ne seront plus recopiées ni reprises. Le fichier du dossier synchronisé n\'est pas supprimé.', 'Désactiver')) {
      run(async () => { await api('POST', '/postes/off'); toast('Synchronisation désactivée.'); await load(); });
    }
  });
  $$('[data-restore]', card).forEach(b => b.addEventListener('click', async () => {
    if (await confirmBox('Reprendre cette version', 'Les données de ce poste seront remplacées par cette version (la version actuelle est d\'abord sauvegardée dans « conflits »). Ce changement sera ensuite envoyé aux autres postes.', 'Reprendre')) {
      run(async () => { await api('POST', '/postes/restore', { name: b.dataset.restore }); toast('Version reprise.'); await load(); });
    }
  }));
}

/* ----------------------------- Journal ----------------------------- */
// Ce qui s'est passé entre les postes (30 derniers jours) : chaque poste tient son journal dans le dossier synchronisé.
const PC_JOURNAL_SHOWN = 50;
const PC_KIND = {
  envoi: ['Envoi', 'a envoyé ses modifications'], reprise: ['Reprise', 'a repris les modifications'], fusion: ['Fusion', 'a fusionné ses modifications avec celles'],
  conflit: ['Conflit', 'a détecté un conflit avec'], resolution: ['Résolution', 'a résolu le conflit avec'], restauration: ['Restauration', 'a repris une version écartée'],
};
function pcJournalHTML(j) {
  const rows = j.events.map(e => {
    const k = PC_KIND[e.kind] || [e.kind, ''];
    const peer = e.peer && ['reprise', 'fusion', 'conflit', 'resolution'].includes(e.kind) ? ` ${e.kind === 'reprise' ? 'du poste' : e.kind === 'fusion' ? 'du poste' : 'le poste'} <b>${esc(e.peer)}</b>` : '';
    return `<li class="pc-ev ${esc(e.kind)}"><span class="pc-ev-when">${esc(PC_WHEN(e.at))}</span>
      <span class="chip pc-ev-kind">${esc(k[0])}</span>
      <span class="pc-ev-what"><b>${esc(e.device)}</b>${e.mine ? ' <span class="muted small">(ce poste)</span>' : ''} ${k[1]}${peer}${e.detail.length ? `<span class="muted small"> · ${e.detail.map(esc).join(' · ')}</span>` : ''}</span></li>`;
  }).join('');
  return `<h3 style="margin:16px 0 6px">Journal</h3>
    <p class="muted small" style="margin:0 0 6px">Ce que chaque poste a envoyé, repris ou fusionné ces 30 derniers jours (le détail ne contient que des nombres, jamais les saisies elles-mêmes).</p>
    ${j.events.length ? `<ul class="pc-journal">${rows}</ul>` : '<p class="muted small">Rien pour l’instant.</p>'}
    ${j.total > PC_JOURNAL_SHOWN ? `<button class="btn link small" id="pcJournalMore">${S.pcJournalAll ? 'Afficher moins' : `Afficher tout (${j.total})`}</button>` : ''}`;
}

/* ----------------------------- Poste vide ----------------------------- */
// Écran de démarrage d'un poste qui n'a encore aucun profil : reprendre ses données depuis le dossier synchronisé.
async function postesStartBox() {
  let info;
  try { info = await api('GET', '/postes'); } catch (e) { return toast(e.message, true); }
  const m = modal(`<h2>Reprendre mes données depuis un autre poste</h2>
    <p class="muted small">Indiquez le dossier OneDrive où Halo a recopié vos données sur l'autre poste. Vos profils client, équipes, saisies et historique sont repris ; il ne restera qu'à ressaisir le jeton Jira sur ce poste.</p>
    ${postesFormHTML({ ...info, enabled: false }, true)}
    <div class="actions"><button class="btn" data-close>Annuler</button></div>`);
  $('#pcSuggest', m.el)?.addEventListener('click', () => { $('#pcFolder', m.el).value = info.suggested; });
  $('#pcSave', m.el).addEventListener('click', () => run(async () => {
    const r = await api('POST', '/postes/config', { folder: $('#pcFolder', m.el).value, deviceName: $('#pcName', m.el).value });
    m.close();
    toast(r.state === 'conflict' ? 'Un conflit est à résoudre.' : 'Données reprises depuis le dossier synchronisé.');
    await load();
  }));
}
