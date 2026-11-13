'use strict';
// Météo du matin ouverte aux participants : côté Scrum Master, dans Daily → Météo équipe.
// Chaque membre saisit sa propre météo depuis son poste (page web/participant/) et ne voit jamais celle des autres ;
// le Scrum Master voit les réponses arriver dans le tour de table. Le lien se ferme avec la photo du jour (côté serveur).
// S'appuie sur app.js (api, modal, toast, run, esc, $, $$, S, renderKeepScroll) et retro-live.js (rlCopy, rlLinkRow) au moment des appels.

const ML = { info: null, timer: null, rev: '', modal: null };
const mlOpen = () => !!(ML.info && ML.info.open);

// Appelée après chaque rendu de la page Météo équipe : dessine le bouton (ou la pastille) puis relit l'état du lien.
async function mlBind() {
  mlDrawSlot();
  try { ML.info = await api('GET', '/daily/live'); } catch (e) { return; }
  ML.rev = ML.info.rev;
  mlDrawSlot();
  if (ML.modal) ML.modal.draw();
  if (mlOpen()) mlTimerOn(); else mlStop();
}

function mlStop() { clearInterval(ML.timer); ML.timer = null; }   // le lien, lui, reste ouvert : la fermeture est explicite

function mlTimerOn() { clearInterval(ML.timer); ML.timer = setInterval(mlPoll, 2000); }

async function mlPoll() {
  if (S.view !== 'team' || !active()) return mlStop();
  let info;
  try { info = await api('GET', '/daily/live'); } catch (e) { return; }
  const changed = info.rev !== ML.rev, closed = mlOpen() && !info.open;
  if (changed || closed || info.participants.length !== ML.info.participants.length) {
    if (document.querySelector('.personal-overlay')) return;   // une saisie est en cours : on relira au prochain passage
    ML.info = info; ML.rev = info.rev;
    if (changed || closed) { try { S.state = await api('GET', '/state'); } catch (e) { return; } renderKeepScroll(); }   // le rendu rappelle mlBind
    else { mlDrawSlot(); if (ML.modal) ML.modal.draw(); }
  } else ML.info = info;
  if (!info.open) mlStop();
}

function mlDrawSlot() {
  const slot = $('#mlSlot');
  if (!slot) return;
  const i = ML.info;
  slot.innerHTML = mlOpen()
    ? `<button class="btn primary" id="mlOpen" title="Lien ouvert : cliquez pour le copier ou le fermer">🟢 Ouvert · ${i.answered}/${i.total} ont répondu</button>`
    : `<button class="btn" id="mlOpen" title="Chaque membre donne sa météo depuis son poste, sans voir celle des autres">Ouvrir aux participants</button>`;
  $('#mlOpen', slot).addEventListener('click', mlModal);
}

function mlModal() {
  const m = modal('<div id="mlBody"></div>', { wide: true, onClose: () => { ML.modal = null; } });
  ML.modal = { close: m.close, draw: () => mlDraw(m) };
  mlDraw(m);
}

function mlDraw(m) {
  const body = $('#mlBody', m.el), i = ML.info || { open: false };
  if (!i.open) {
    body.innerHTML = `<h2>Ouvrir la météo du matin aux participants</h2>
      <p>Chaque membre de l’équipe ouvre le lien, indique son prénom puis donne sa météo (avec un commentaire si besoin). <b>Personne ne voit la météo des autres</b> : elles apparaissent dans le tour de table quand vous présentez le daily.</p>
      <p class="muted small">Halo crée un lien temporaire (tunnel gratuit). Il se ferme avec le bouton ci-dessous ou automatiquement à la prise de la photo du jour. Une rétrospective ouverte aux participants empêche d’ouvrir la météo (un seul lien à la fois).</p>
      <div class="actions"><button class="btn primary" id="mlGo">Ouvrir aux participants</button><button class="btn" data-close>Annuler</button></div>`;
    $('#mlGo', body).addEventListener('click', e => {
      e.target.disabled = true; e.target.textContent = 'Ouverture en cours…';
      run(async () => { ML.info = await api('POST', '/daily/live/open', {}); ML.rev = ML.info.rev; mlTimerOn(); mlDrawSlot(); mlDraw(m); }).finally(() => { if (!mlOpen() && ML.modal) mlDraw(m); });
    });
  } else {
    body.innerHTML = `<h2>Météo du matin ouverte aux participants</h2>
      ${i.publicUrl ? rlLinkRow('Lien à envoyer à l’équipe (par exemple dans Teams)', i.publicUrl) : ''}
      ${i.tunnelError ? `<div class="warn-box" role="alert"><b>${esc(i.tunnelError)}</b><br><span class="small">Sans tunnel, seuls les participants sur le même réseau ou en VPN peuvent rejoindre avec l’adresse ci-dessous.</span></div>` : ''}
      ${(i.lanUrls || []).map((u, k) => rlLinkRow(i.publicUrl ? 'Même réseau ou VPN' : 'Adresse sur le réseau local' + (i.lanUrls.length > 1 ? ` (${k + 1})` : ''), u)).join('')}
      ${rlLinkRow('Cet ordinateur (essai)', i.localUrl)}
      <h3>${i.answered}/${i.total} ont répondu · ${i.participants.filter(p => p.online).length} en ligne</h3>
      <ul class="rs-qlist">${i.participants.map(p => `<li><span>${p.online ? '🟢' : '⚪'} ${esc(p.name)}${p.free ? ' <span class="muted small">(libre)</span>' : ''}</span>${p.free ? '' : `<button class="btn link small" data-ml-release="${esc(p.name)}" title="Quelqu’un d’autre (ou le même sur un nouvel appareil) pourra prendre ce prénom">Libérer</button>`}</li>`).join('') || '<li class="muted small">Personne n’est encore arrivé.</li>'}</ul>
      <p class="muted small">Un prénom reste réservé au poste qui l’a pris : si quelqu’un change d’appareil, cliquez sur <b>Libérer</b> à côté de son prénom.</p>
      <p class="muted small">Le lien se ferme aussi tout seul à la prise de la photo du jour, ou au changement de journée.</p>
      <div class="actions"><button class="btn" id="mlClose">Fermer aux participants</button><button class="btn primary" data-close>Fermer cette fenêtre</button></div>`;
    $$('[data-rl-copy]', body).forEach(b => b.addEventListener('click', () => rlCopy(b.dataset.rlCopy)));
    $$('[data-ml-release]', body).forEach(b => b.addEventListener('click', () => run(async () => {
      ML.info = await api('POST', '/daily/live/release', { name: b.dataset.mlRelease }); mlDraw(m);
      toast(`${b.dataset.mlRelease} peut maintenant se reconnecter depuis un autre poste.`);
    })));
    $('#mlClose', body).addEventListener('click', () => run(async () => {
      ML.info = await api('POST', '/daily/live/close'); mlStop(); mlDrawSlot(); mlDraw(m);
    }));
  }
  $$('[data-close]', m.el).forEach(b => { b.onclick = () => m.close(); });
}
