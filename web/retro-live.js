'use strict';
// Animation de rétrospective ouverte aux participants : côté Scrum Master.
// Le Scrum Master reste seul à piloter : il ouvre la séance, change d'étape, révèle les post-its, ouvre le vote, rattache un prénom.
// Les participants (page web/participant/) suivent son étape et ajoutent leurs réponses ; ce module les relit toutes les 2 secondes.
// S'appuie sur retro.js (RS, rsApi, rsRender…), le socle (modal, toast, run, esc, $, $$) et app.js (api) au moment des appels.

const RL = { info: null, timer: null, sig: '', modal: null, hidden: new Set() };

const rlOpen = () => !!(RL.info && RL.info.open);
const rlOnline = () => (RL.info ? RL.info.participants.filter(p => p.online).length : 0);
const rlCollect = st => (st.kind === 'postits' || st.kind === 'board' ? st : (st.kind === 'group' || st.kind === 'vote') ? RS.s.steps.find(x => x.id === st.source) || null : null);

// Au démarrage de l'animation : reprend une séance déjà ouverte (par exemple après avoir quitté puis rouvert l'animation).
async function rlStart() {
  RL.info = null; RL.sig = '';
  try { RL.info = await rsApi('GET', '/live'); if (rlOpen()) RL.hidden = new Set((await rsApi('GET', '/live/data')).hidden || []); } catch (e) { return; }
  if (rlOpen()) { rlTimerOn(); rlPushStep(); }
  if (RS.el) rsRender();
}

// À la fermeture de l'animation ; `close` : le déroulé est mené jusqu'au bout, la séance est alors fermée aux participants.
async function rlStop(close) {
  clearInterval(RL.timer); RL.timer = null;
  if (RL.modal) { try { RL.modal.close(); } catch (e) { /* déjà fermée */ } RL.modal = null; }
  if (close && rlOpen()) { try { await rsApi('POST', '/live/close'); } catch (e) { /* tant pis : se fermera au prochain démarrage */ } }
  RL.info = null;
}

function rlTimerOn() { clearInterval(RL.timer); RL.timer = setInterval(rlPoll, 2000); }

// Les participants suivent l'étape du Scrum Master.
function rlPushStep() {
  if (!rlOpen() || !RS.s) return;
  const st = RS.s.steps[RS.i], ice = RS.ice && RS.ice[st.id], d = RS.drawn && RS.drawn[st.id];
  const shown = st.kind !== 'draw' ? undefined : st.draw === 'icebreaker' ? { q: ice && ice.q ? ice.q.text : '', who: ice ? ice.who : '' } : st.draw === 'member' ? { q: '', who: d ? d.current : '' } : { q: d ? d.current : '', who: '' };
  rsApi('PUT', '/live', { stepId: st.id, shown }).catch(() => { /* réessayé à la prochaine étape */ });
}

// Une saisie, une fenêtre ou un glisser en cours : on ne redessine pas l'écran sous les doigts du Scrum Master.
const rlBusy = () => !!(RS.el && (RS.el.querySelector('.overlay, .drag') || (RS.el.contains(document.activeElement) && ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName))));

async function rlPoll() {
  if (!RS.el || !rlOpen()) return;
  try {
    const [info, data] = await Promise.all([rsApi('GET', '/live'), rsApi('GET', '/live/data')]);
    RL.info = info; RL.hidden = new Set(data.hidden || []);
    if (RL.modal) RL.modal.draw();
    const sig = JSON.stringify([data, info.participants, info.revealed, info.voteOpen, info.open]);
    if (sig === RL.sig) return;
    if (rlBusy()) return;   // la signature n'est pas mémorisée : on réessaie au prochain passage
    RL.sig = sig;
    Object.assign(RS.s, { notes: data.notes, checkins: data.checkins, roti: data.roti, themes: data.themes });
    rsRender();
  } catch (e) { /* connexion perdue un instant : on réessaie */ }
}

/* ---------- bouton de l'en-tête et fenêtre ---------- */

const rlButtonHTML = () => `<button class="btn${rlOpen() ? ' primary' : ''}" id="rsLive" title="Ouvrir la séance aux participants" aria-label="Participants${rlOpen() ? `, ${rlOnline()} en ligne` : ''}">👥 ${rlOpen() ? `${rlOnline()} en ligne` : 'Participants'}</button>`;

const rlCopy = async text => { try { await navigator.clipboard.writeText(text); toast('Lien copié.'); } catch (e) { toast('Copie impossible : sélectionnez le lien et copiez-le.', true); } };

function rlModal() {
  const m = modal('<div id="rlBody"></div>', { wide: true, onClose: () => { RL.modal = null; } });
  RL.modal = { close: m.close, draw: () => rlDraw(m) };
  rlDraw(m);
}

function rlLinkRow(label, url, id) {
  return `<div class="field"><span>${esc(label)}</span><div class="row" style="gap:8px"><input type="text" readonly value="${esc(url)}" ${id ? `id="${id}"` : ''} aria-label="${esc(label)}" style="flex:1" onfocus="this.select()"><button class="btn" data-rl-copy="${esc(url)}">Copier</button></div></div>`;
}

function rlDraw(m) {
  rlDrawBody(m);
  $$('[data-close]', m.el).forEach(b => { b.onclick = () => m.close(); });   // contenu redessiné : boutons de fermeture rebranchés
}

function rlDrawBody(m) {
  const body = $('#rlBody', m.el), i = RL.info;
  if (!rlOpen()) {
    body.innerHTML = `<h2>Ouvrir la séance aux participants</h2>
      <p>Chaque membre de l’équipe rejoint depuis son propre poste, indique son prénom, puis renseigne sa météo, ses post-its, ses votes et son ROTI. Vous gardez seul la main sur le déroulé.</p>
      <p class="muted small">Halo crée un lien temporaire (tunnel gratuit) : seule cette adresse donne accès à la séance, et elle se coupe quand vous fermez. Les post-its restent cachés aux autres jusqu’à ce que vous les révéliez.</p>
      <div class="actions"><button class="btn primary" id="rlOpen">Ouvrir aux participants</button><button class="btn help-q" id="rlHelp" aria-label="Aide : télécharger et installer cloudflared" title="Comment installer cloudflared (le tunnel gratuit) ?">?</button><button class="btn" data-close>Annuler</button></div>`;
    $('#rlHelp', body).addEventListener('click', mlHelpModal);   // aide partagée avec la météo du matin (web/meteo-live.js)
    $('#rlOpen', body).addEventListener('click', e => {
      e.target.disabled = true; e.target.textContent = 'Ouverture en cours…';
      run(async () => { RL.info = await rsApi('POST', '/live/open', {}); rlTimerOn(); rlPushStep(); rlDraw(m); if (RS.el) rsRender(); });
    });
    return;
  }
  body.innerHTML = `<h2>Séance ouverte aux participants</h2>
    ${i.publicUrl ? rlLinkRow('Lien à envoyer à l’équipe (par exemple dans Teams)', i.publicUrl) : ''}
    ${i.tunnelError ? `<div class="warn-box" role="alert"><b>${esc(i.tunnelError)}</b><br><span class="small">Sans tunnel, seuls les participants sur le même réseau ou en VPN peuvent rejoindre avec l’adresse ci-dessous.</span></div>` : ''}
    ${i.lanUrls.map((u, k) => rlLinkRow(i.publicUrl ? 'Même réseau ou VPN' : 'Adresse sur le réseau local' + (i.lanUrls.length > 1 ? ` (${k + 1})` : ''), u)).join('')}
    ${rlLinkRow('Cet ordinateur (essai)', i.localUrl, 'rlLocal')}
    <h3>Participants (${rlOnline()} en ligne)</h3>
    <ul class="rs-qlist" id="rlList">${i.participants.map(p => `<li><span>${p.online ? '🟢' : '⚪'} ${esc(p.name)}${p.free ? ' <span class="muted small">(libre)</span>' : ''}</span>${p.free ? '' : `<button class="btn link small" data-rl-release="${esc(p.name)}" title="Quelqu’un d’autre (ou le même sur un nouvel appareil) pourra prendre ce prénom">Libérer</button>`}<button class="btn link small" data-rl-remove="${esc(p.name)}" title="Retirer ce membre de l’équipe (ajouté par erreur)">Retirer de l’équipe</button></li>`).join('') || '<li class="muted small">Personne n’est encore arrivé.</li>'}</ul>
    <p class="muted small">Les post-its et les votes sont anonymes à l’affichage : l’identité reste dans le fichier de données de Halo.</p>
    <div class="actions"><button class="btn" id="rlClose">Fermer aux participants</button><button class="btn primary" data-close>Fermer cette fenêtre</button></div>`;
  $$('[data-rl-copy]', body).forEach(b => b.addEventListener('click', () => rlCopy(b.dataset.rlCopy)));
  $$('[data-rl-release]', body).forEach(b => b.addEventListener('click', () => run(async () => {
    RL.info = await rsApi('POST', '/live/release', { name: b.dataset.rlRelease }); rlDraw(m);
    toast(`${b.dataset.rlRelease} peut maintenant se reconnecter depuis un autre poste.`);
  })));
  $$('[data-rl-remove]', body).forEach(b => b.addEventListener('click', () => run(async () => {
    const mem = (active().members || []).find(x => x.name === b.dataset.rlRemove);
    if (!mem) return toast('Ce membre est introuvable.', true);
    if (!await confirmBox(`Retirer « ${mem.name} » de l’équipe ?`, 'Il ne sera plus proposé aux participants. Ses réponses de cette séance sont conservées.')) return;
    await api('PUT', `/members/${mem.id}`, { active: false }); mem.active = false; RS.touched = true;
    toast(`${mem.name} a été retiré de l’équipe.`);
  })));
  $('#rlClose', body).addEventListener('click', () => run(async () => {
    RL.info = await rsApi('POST', '/live/close'); clearInterval(RL.timer); RL.timer = null; rlDraw(m); if (RS.el) rsRender();
  }));
}

/* ---------- barre de pilotage (collecte) et rattachement des prénoms ---------- */

// Appelée après chaque rendu de l'animation : ajoute le bouton de la fenêtre, la barre « Révéler / Vote » et l'action « prénom » sur les post-its.
function rlBind(st) {
  const el = RS.el, btn = $('#rsLive', el);
  if (btn) btn.addEventListener('click', rlModal);
  if (!rlOpen()) return;
  // Post-its de participants pas encore révélés : le texte reste masqué, y compris pour le Scrum Master.
  $$('.rs-note', el).forEach(div => {
    const id = div.dataset.note, n = RS.s.notes.find(x => x.id === id);
    if (!n || !RL.hidden.has(id) || RL.info.revealed[n.stepId]) return;
    const t = $('.rs-note-text', div);
    if (t) { t.textContent = '🔒 Post-it caché'; t.classList.add('rl-hidden'); }
  });
  const coll = rlCollect(st), main = $('.rs-body', el);
  // Check-in et ROTI : qui a déjà répondu, en grand (c'est ce qui décide d'avancer).
  if (main && (st.kind === 'checkin' || st.kind === 'roti')) {
    const answers = (st.kind === 'checkin' ? RS.s.checkins : RS.s.roti)[st.id] || {}, answered = Object.keys(answers).length;
    const present = new Set([...rsMembers(), ...Object.keys(answers)]), waiting = [...present].filter(n => !answers[n]);
    const cnt = document.createElement('div');
    cnt.className = 'rs-tools rl-count'; cnt.id = 'rlCount'; cnt.setAttribute('role', 'status');
    cnt.innerHTML = `<span class="rl-count-n"><b>${answered}</b>/${present.size}</span> <span>ont répondu</span>${waiting.length ? `<span class="muted"> · en attente : ${waiting.map(esc).join(', ')}</span>` : ' <span>✓ tout le monde</span>'}`;
    main.prepend(cnt);
  }
  if (coll && main) {
    const revealed = !!RL.info.revealed[coll.id], voting = !!RL.info.voteOpen[coll.id], n = RS.s.notes.filter(x => x.stepId === coll.id).length;
    const bar = document.createElement('div');
    bar.className = 'rs-tools'; bar.id = 'rlBar';
    bar.innerHTML = `<span class="muted">👥 ${rlOnline()} en ligne · ${revealed ? 'post-its révélés aux participants' : `${n} post-it${n > 1 ? 's' : ''} caché${n > 1 ? 's' : ''} aux participants`}${voting ? ' · vote ouvert' : ''}</span>
      <span class="row" style="gap:12px">${!revealed ? '<button class="btn primary" id="rlReveal">Révéler les post-its</button>' : ''}
      ${revealed && st.kind === 'vote' ? `<button class="btn ${voting ? '' : 'primary'}" id="rlVote">${voting ? 'Clore le vote des participants' : 'Ouvrir le vote aux participants'}</button>` : ''}</span>`;
    main.prepend(bar);
    const act = (id, path, body) => $(id, bar) && $(id, bar).addEventListener('click', () => run(async () => {
      RL.info = await rsApi('POST', path, body); rsRender();
      if (id === '#rlVote' && voting && RS.s.notes.some(x => x.stepId === coll.id && x.votes > 0)) rsConfetti();   // vote clos
    }));
    act('#rlReveal', '/live/reveal', { stepId: coll.id, revealed: true });
    act('#rlVote', '/live/vote', { stepId: coll.id, open: !voting });
  }
  // Rattacher un prénom à un post-it : le Scrum Master seul, au cas par cas (affichage anonyme par défaut).
  if (coll && RL.info.revealed[coll.id]) $$('.rs-note', el).forEach(div => {
    const note = RS.s.notes.find(x => x.id === div.dataset.note), meta = $('.rs-note-meta', div);
    if (!note || !meta) return;
    const b = document.createElement('button');
    b.className = 'btn link small'; b.dataset.rlAuthor = note.id; b.textContent = note.author ? '👤 Changer' : '👤 Prénom';
    b.title = 'Rattacher un prénom à ce post-it'; b.setAttribute('aria-label', 'Rattacher un prénom à ce post-it');
    b.addEventListener('click', async () => {
      const name = await promptBox('Auteur du post-it', 'Prénom de l’auteur (vide pour retirer)', note.author || '', 'Enregistrer');
      if (name === null) return;
      run(async () => { Object.assign(note, await rsApi('PUT', `/notes/${note.id}`, { author: name.trim() })); rsRender(); });
    });
    meta.insertBefore(b, meta.firstChild);
  });
}
