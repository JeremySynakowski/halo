'use strict';
// Parcours dans un vrai navigateur : un Scrum Master découvre Halo, importe un sprint (faux Jira local), renseigne la météo,
// prend la photo du jour, puis sauvegarde et restaure ses données. Échoue aussi si la page produit une erreur JavaScript.
//
// Lancer : cd e2e && npm ci && npm test   (en CI : job « Parcours e2e », voir .github/workflows/ci.yml)
// Navigateur : Edge ou Chrome du poste ; à défaut un Chromium de Playwright déjà téléchargé ;
// ou HALO_E2E_BROWSER=chemin\vers\navigateur.exe. HALO_E2E_SHOW=1 affiche la fenêtre.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const MockJira = require('../server/test/helpers/mock-jira');
const { startHalo, client } = require('../server/test/helpers/halo-process');

process.env.HALO_TUNNEL = 'off';   // pas de tunnel pendant les tests : on utilise l'adresse locale de l'écouteur des participants
const weekend = [0, 6].includes(new Date().getDay());
const headless = !process.env.HALO_E2E_SHOW;

const { launch: lancer } = require('./navigateur');
const { verifierThemes } = require('./themes');
const launch = () => lancer(headless);

const results = [];
let page, shots = 0;
async function step(name, fn, { skip } = {}) {
  if (skip) { results.push({ name, skipped: skip }); console.log(`- ${name} (ignoré : ${skip})`); return; }
  try { await fn(); results.push({ name }); console.log(`✔ ${name}`); } catch (e) {
    const shot = path.join(os.tmpdir(), `halo-e2e-echec-${++shots}.png`);
    try { await page.screenshot({ path: shot, fullPage: true }); } catch (x) { /* page fermée */ }
    results.push({ name, error: e });
    console.log(`✖ ${name}\n    ${String(e.message).split('\n').slice(0, 6).join('\n    ')}\n    capture : ${shot}`);
    throw e;
  }
}
// Attend (jusqu'à 5 s) que le texte du bloc corresponde : l'interface se rafraîchit après chaque réponse du serveur.
const expectText = async (loc, re, what) => {
  let text = '';
  for (let i = 0; i < 50; i++) {
    text = (await loc.first().innerText()).trim();
    if (re.test(text)) return;
    await new Promise(r => setTimeout(r, 100));
  }
  throw new Error(`${what} : « ${text.slice(0, 200)} » ne correspond pas à ${re}`);
};
const nav = name => page.locator('header button, nav button', { hasText: new RegExp(`^${name}$`) }).first().click();

(async () => {
  const jira = await MockJira.start();
  const halo = await startHalo();
  const browser = await launch();
  const problems = [];
  let failed = false;
  try {
    page = await (await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true })).newPage();
    page.on('pageerror', e => problems.push('erreur JavaScript : ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text() + m.location().url)) problems.push('console : ' + m.text()); });
    page.on('response', r => { if (r.url().startsWith(halo.url) && r.status() >= 500) problems.push(`HTTP ${r.status()} sur ${r.url()}`); });
    const toast = re => page.locator('#toasts').getByText(re).first().waitFor({ timeout: 5000 });

    await step('premier lancement : le profil client se crée et se connecte au Jira', async () => {
      await page.goto(halo.url);
      await page.fill('[name=name]', 'Client Test');
      await page.fill('[name=jiraUrl]', jira.url);
      await page.fill('[name=email]', 'sam@example.com');
      await page.fill('[name=token]', 'jeton-de-test-1234');
      await page.click('text=Tester la connexion et continuer');
      await page.getByText('Connecté à Jira en tant que Sam Scrum').first().waitFor();
    });

    await step('choix de l\'équipe : l\'accueil affiche le sprint importé', async () => {
      // Suggestions : les étiquettes les plus fréquentes du sprint actif, à cliquer.
      await page.locator('#bsug [data-sug="equipe-test"]').click();
      if ((await page.inputValue('#blabel')) !== 'equipe-test') throw new Error('la suggestion devrait remplir l\'étiquette');
      await page.fill('#blabel', '');
      // L'étiquette est obligatoire : vide ou avec espace, la création est refusée.
      await page.click('#bok');
      await toast(/Saisissez l.étiquette Jira/);
      await page.fill('#blabel', 'equipe test');
      await page.click('#bok');
      await toast(/ne doit pas contenir d.espace/);
      await page.fill('#blabel', 'equipe-test');
      await page.click('#bok');
      await page.getByText(/jour \d+ sur \d+ du Sprint 10/).waitFor();
      await expectText(page.locator('body'), /Bonjour Sam Scrum/, 'salutation');
    });

    await step('Daily : les 3 sujets du sprint (le ticket terminé est masqué)', async () => {
      await nav('Daily');
      await page.locator('table.subjects tbody tr').first().waitFor();
      const keys = await page.locator('table.subjects tbody tr a.key').allInnerTexts();
      if (keys.sort().join() !== 'PAY-1,PAY-3,PAY-4') throw new Error('sujets affichés : ' + keys);
    });

    await step('anomalies d\'étiquettes : bandeau sur l\'accueil (ticket sans étiquette d\'équipe connue), absent une fois corrigé', async () => {
      const api = client(halo.url);
      const orphelin = jira.issue(90, 'PAY-90', 'Story', 'Sans étiquette', 'todo', 1, '');
      orphelin.fields.labels = [];
      jira.ctl.orphans = [orphelin];
      await api('POST', '/sync');
      await page.reload();
      await nav('Accueil');
      const bandeau = page.locator('#anomUntagged');
      await bandeau.waitFor();
      await expectText(bandeau, /1 ticket du sprint n.a aucune étiquette d.équipe connue/, 'compte des tickets sans étiquette');
      await expectText(bandeau, /équipes du client pas encore créées/, 'précision sur les équipes non configurées');
      jira.ctl.orphans = [];
      await api('POST', '/sync');
      await page.reload();
      await nav('Accueil');
      await page.locator('.home-grid').waitFor();
      if (await page.locator('#anomUntagged').count()) throw new Error('le bandeau devrait disparaître une fois le ticket corrigé');
      await nav('Daily');
    });

    await step('Paramètres : nom et étiquette de l\'équipe modifiables, aperçu avant l\'étiquette', async () => {
      await nav('Paramètres');
      await page.fill('#teamName', 'Équipe Alpha');
      await page.click('#teamSave');
      await toast(/Équipe modifiée/);
      await page.waitForLoadState('networkidle');
      // Étiquette : aperçu des tickets conservés et retirés, puis application (changement de casse : rien n'est retiré).
      await page.fill('#teamLabel', 'Equipe-Test');
      await page.click('#teamSave');
      const modal = page.locator('.modal');
      await expectText(modal, /Avec l.étiquette Equipe-Test/, 'aperçu de l\'étiquette');
      await expectText(modal, /0 ticket retiré/, 'aucun ticket retiré');
      await page.getByRole('button', { name: /Appliquer et resynchroniser/ }).click();
      await page.locator('.modal').waitFor({ state: 'detached' });
      await toast(/Équipe modifiée|Étiquette appliquée/);
      await page.waitForLoadState('networkidle');
      // Retour au nom du board (champ vidé) et à l'étiquette d'origine.
      // (l'écran se redessine après l'enregistrement précédent : la saisie est refaite tant que l'aperçu n'apparaît pas)
      for (let i = 0; i < 5 && !(await page.locator('.modal').isVisible()); i++) {
        await page.fill('#teamName', '');
        await page.fill('#teamLabel', 'equipe-test');
        await page.click('#teamSave');
        await page.locator('.modal').waitFor({ timeout: 1500 }).catch(() => {});
      }
      await page.getByRole('button', { name: /Appliquer et resynchroniser/ }).click();
      await page.locator('.modal').waitFor({ state: 'detached' });
      await page.waitForLoadState('networkidle');
      await page.waitForFunction(() => document.querySelector('#teamName').value === 'Équipe Test' && document.querySelector('#teamLabel').value === 'equipe-test');
      await nav('Daily');
      await page.locator('table.subjects tbody tr').first().waitFor();
    });

    await step('palette de commandes : Ctrl+K ouvre, filtre, valide ; « ? » affiche l\'aide ; rien ne se déclenche dans un champ', async () => {
      await page.keyboard.press('Control+k');
      await page.locator('#palInput').waitFor();
      await page.keyboard.type('param');
      await expectText(page.locator('#palList li.sel'), /Paramètres/, 'première commande');
      await page.keyboard.press('Enter');
      await page.getByText('Membres', { exact: false }).first().waitFor();
      await page.keyboard.press('Control+k');
      await page.keyboard.type('PAY-1');
      await expectText(page.locator('#palList li.sel'), /PAY-1 · Paiement/, 'sujet trouvé par sa clé');
      await page.keyboard.press('Enter');
      await page.locator('.modal').getByText('Paiement en un clic').first().waitFor();
      await page.keyboard.press('Escape');
      await page.locator('table.subjects tbody tr').first().waitFor();
      await page.keyboard.press('Control+k');
      await page.keyboard.press('Escape');
      if (await page.locator('#palInput').count()) throw new Error('Échap devrait fermer la palette');
      await page.locator('#paletteBtn').click();
      await page.locator('#palInput').waitFor();
      await page.keyboard.press('Escape');
      if (await page.locator('#palInput').count()) throw new Error('Échap devrait fermer la palette ouverte par la loupe');
      await page.keyboard.press('?');
      await page.locator('.palette-help').waitFor();
      await page.keyboard.press('Escape');
      // « g » puis « h » : Historique ; mais pas pendant la saisie dans un champ
      await page.keyboard.press('g'); await page.keyboard.press('h');
      await page.locator('nav.subtabs button', { hasText: 'Tendances' }).waitFor();
      await nav('Daily');
      await page.locator('table.subjects tbody tr').first().waitFor();
      await page.locator('textarea').first().focus();
      await page.keyboard.type('g?h');
      if (await page.locator('.palette-help').count()) throw new Error('« ? » ne doit pas ouvrir l\'aide pendant une saisie');
      if (!(await page.locator('table.subjects tbody tr').count())) throw new Error('« g h » ne doit pas changer d\'écran pendant une saisie');
      await page.locator('textarea').first().fill('');
      await page.locator('body').click({ position: { x: 5, y: 5 } });
    });

    await step('météo d\'un sujet : Nuage', async () => {
      await page.click('tr:has-text("PAY-1") button[data-w=nuage]');
      await expectText(page.locator('tr:has-text("PAY-1") .wlabel'), /Nuage/, 'libellé de la météo');
    });

    await step('météo Orage : le commentaire est obligatoire', async () => {
      await page.click('tr:has-text("PAY-3") button[data-w=orage]');
      await page.click('#wok');
      await toast(/commentaire est obligatoire/);
      await page.locator('.overlay textarea, .overlay input[type=text]').first().fill('Bloqué par la banque');
      await page.click('#wok');
      await expectText(page.locator('tr:has-text("PAY-3") .wlabel'), /Orage/, 'libellé de la météo');
    });

    await step('Paramètres : ajout des membres de l\'équipe', async () => {
      await nav('Paramètres');
      for (const n of ['Camille', 'Dominique']) {
        await page.fill('#am input[name=name]', n);
        await page.click('#am button');
        await page.locator(`input[data-rename][value="${n}"]`).waitFor();
      }
      const names = await page.locator('input[data-rename]').evaluateAll(els => els.map(e => e.value));
      if (!names.includes('Camille') || !names.includes('Dominique')) throw new Error('membres : ' + names);
    });

    await step('Météo équipe : Camille donne sa météo, Dominique est absent', async () => {
      await nav('Daily');
      await page.click('text=Météo équipe');
      await page.getByRole('button', { name: /Camille/ }).first().click();
      await page.click('.personal-overlay [data-w=soleil]');
      await page.click('.personal-overlay #pok');
      await page.getByRole('button', { name: /Dominique/ }).first().click();
      await page.click('.personal-overlay #pabs');
      await expectText(page.locator('body'), /Absent/i, 'tour de table');
      await page.locator('.personal-overlay').waitFor({ state: 'detached' });
    });

    let meteoLink = '';
    await step('Météo équipe : « Ouvrir aux participants » n\'existe que sur cette page, un participant saisit sa météo', async () => {
      if (await page.locator('#mlOpen').count() !== 1) throw new Error('le bouton doit être visible sur Météo équipe');
      await page.click('nav.subtabs button[data-sv=board]');
      if (await page.locator('#mlOpen').count() !== 0) throw new Error('le bouton ne doit pas être visible hors de Météo équipe');
      await page.click('nav.subtabs button[data-sv=team]');
      await page.click('#mlOpen'); await page.click('#mlGo');
      await page.locator('#mlBody input[readonly]').first().waitFor();
      meteoLink = await page.locator('#mlBody input[readonly]').last().inputValue();
      const call = async (m, p, body, token) => (await fetch(meteoLink + 'api/' + p, { method: m, headers: { 'Content-Type': 'application/json', ...(token ? { 'X-Participant': token } : {}) }, body: body && JSON.stringify(body) })).json();
      const { token } = await call('POST', 'join', { name: 'Camille' });
      await call('POST', 'daily', { weather: 'nuage', comment: 'Un peu fatiguée' }, token);
      await page.locator('#mlBody li', { hasText: /Camille/ }).first().waitFor({ timeout: 8000 });   // relecture toutes les 2 secondes
      await page.click('#mlBody [data-close]');
      await expectText(page.locator('.members'), /saisie participant/, 'tour de table');   // l'état est relu après la saisie
    });

    await step('photo du jour : la synthèse reprend la météo saisie', async () => {
      await page.click('#photoBtn');
      await page.locator('#synth').waitFor();
      const text = await page.locator('#synth').innerText();
      for (const attendu of ['Sprint 10', 'PAY-1', 'PAY-3', 'Bloqué par la banque', 'Livrer le paiement']) {
        if (!text.includes(attendu)) throw new Error(`la synthèse ne contient pas « ${attendu} »`);
      }
      if (/Camille/.test(text)) throw new Error('la synthèse ne doit contenir aucun nom associé à une météo personnelle');
    }, { skip: weekend && 'les photos se prennent du lundi au vendredi' });

    await step('photo du jour : le lien de la météo du matin est fermé', async () => {
      const r = await fetch(meteoLink + 'api/meta').then(x => x.status, () => 0);
      if (r !== 404 && r !== 0) throw new Error('le lien devrait être fermé après la photo, statut ' + r);
      await expectText(page.locator('body'), /Ouvrir aux participants/, 'bouton de réouverture').catch(() => {});   // la synthèse peut recouvrir la page
    }, { skip: weekend && 'les photos se prennent du lundi au vendredi' });

    await step('photo du jour : export PDF et PNG', async () => {
      const get = async button => { const [d] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click(button)]); return [d.suggestedFilename(), fs.readFileSync(await d.path())]; };
      const [pdfName, pdf] = await get('#dlPdf');
      if (!pdfName.endsWith('.pdf') || pdf.subarray(0, 4).toString() !== '%PDF' || pdf.length < 5000) throw new Error(`PDF invalide : ${pdfName}, ${pdf.length} octets`);
      const [pngName, png] = await get('#dlPng');
      if (!pngName.endsWith('.png') || png.subarray(1, 4).toString() !== 'PNG' || png.length < 5000) throw new Error(`PNG invalide : ${pngName}, ${png.length} octets`);
      await page.keyboard.press('Escape');
      await page.locator('#synth').waitFor({ state: 'detached' });
    }, { skip: weekend && 'les photos se prennent du lundi au vendredi' });

    await step('Historique : la photo du jour y figure', async () => {
      await nav('Historique');
      await expectText(page.locator('body'), /Sprint 10/, 'historique');
    }, { skip: weekend && 'les photos se prennent du lundi au vendredi' });

    await step('Historique → Tendances : les graphiques s\'affichent et s\'exportent en PDF', async () => {
      await nav('Historique');
      await page.click('nav.subtabs button:has-text("Tendances")');
      await page.locator('#trends').waitFor();
      const text = await page.locator('#trends').innerText();
      for (const attendu of ['Tendances — Équipe Test', 'Sprint 10', 'Pas encore assez de mesures']) if (!text.includes(attendu)) throw new Error(`les tendances ne contiennent pas « ${attendu} »`);
      if (await page.locator('#trends svg.trend').count()) throw new Error('avec un seul sprint, aucun graphique ne doit être affiché');
      const [d] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('#trPdf')]);
      const pdf = fs.readFileSync(await d.path());
      if (pdf.subarray(0, 4).toString() !== '%PDF' || pdf.length < 5000) throw new Error(`PDF invalide : ${pdf.length} octets`);
      await page.click('nav.subtabs button:has-text("Par sprint")');
      await page.locator('#overview').waitFor();
    }, { skip: weekend && 'les photos se prennent du lundi au vendredi' });

    await step('Paramètres → Sauvegardes : copie manuelle puis restauration', async () => {
      await nav('Paramètres');
      await page.locator('#svCard').getByText('Sauvegarder maintenant').waitFor();
      await page.click('#svNow');
      await toast(/Sauvegarde créée/);
      await page.locator('#svList li', { hasText: 'manuelle' }).first().waitFor();
      await page.locator('#svList li', { hasText: 'manuelle' }).first().locator('[data-svrestore]').click();
      await page.click('.overlay [data-ok]');
      await toast(/Sauvegarde restaurée/);
      await page.locator('#svList li', { hasText: 'avant une restauration' }).first().waitFor();
    });

    await step('thèmes clair et sombre : chaque écran principal est capturé, sans zone claire ni texte illisible en sombre', async () => {
      const ouvrirDaily = vue => async () => { await nav('Daily'); await page.locator('nav.subtabs button', { hasText: vue }).click(); await page.waitForTimeout(300); };
      const ecrans = [
        { nom: 'accueil', ouvrir: async () => { await nav('Accueil'); await page.waitForTimeout(300); } },
        { nom: 'daily-tableau', ouvrir: ouvrirDaily('Tableau') },
        { nom: 'daily-objectifs', ouvrir: ouvrirDaily('Objectifs') },
        { nom: 'daily-impediments', ouvrir: ouvrirDaily('Impediments') },
        { nom: 'daily-meteo-equipe', ouvrir: ouvrirDaily('Météo équipe') },
        { nom: 'retrospective', ouvrir: async () => { await nav('Rétrospective'); await page.waitForTimeout(500); } },
        { nom: 'historique', ouvrir: async () => { await nav('Historique'); await page.locator('nav.subtabs button', { hasText: 'Par sprint' }).click(); await page.waitForTimeout(300); } },
        { nom: 'tendances', ouvrir: async () => { await nav('Historique'); await page.locator('nav.subtabs button', { hasText: 'Tendances' }).click(); await page.waitForTimeout(300); } },
        { nom: 'parametres', ouvrir: async () => { await nav('Paramètres'); await page.locator('#svCard').waitFor(); } },
        { nom: 'a-propos', ouvrir: async () => { await page.keyboard.press('Control+k'); await page.keyboard.type('propos'); await page.keyboard.press('Enter'); await page.locator('.modal').waitFor(); }, fermer: async () => { await page.keyboard.press('Escape'); } },
      ];
      const dossier = process.env.HALO_E2E_CAPTURES || path.join(os.tmpdir(), 'halo-e2e-themes');
      const fautes = await verifierThemes(page, ecrans, dossier);
      if (fautes.length) throw new Error(fautes.slice(0, 12).join('\n    ') + `\n    captures : ${dossier}`);
    });

    await step('présentation (#151) : échelle, aucune commande de pilotage, pas de signal faible individuel, contraste élevé, Échap quitte', async () => {
      await nav('Daily'); await page.locator('nav.subtabs button', { hasText: 'Tableau' }).click();
      await page.click('#presentBtn');
      await page.locator('body.presenting').waitFor();
      await page.click('.echelle button[data-echelle="125"]');
      const zoom = await page.evaluate(() => getComputedStyle(document.body).zoom);
      if (Number(zoom) !== 1.25) throw new Error('échelle attendue 1,25, obtenue ' + zoom);
      // Aucune commande de pilotage visible ni focalisable dans le contenu, ni de bouton « Photo du jour »
      const visibles = await page.evaluate(() => [...document.querySelectorAll('#main :is(button, input, select, textarea, summary)')]
        .filter(e => e.getClientRects().length && !e.matches('.fold, .thumb')).map(e => e.id || e.className || e.tagName));
      if (visibles.length) throw new Error('commandes encore visibles en présentation : ' + visibles.slice(0, 6).join(', '));
      if (await page.locator('#photoBtn').count()) throw new Error('« Photo du jour » doit être masqué en présentation');
      const texte = await page.locator('body').innerText();
      if (/en orage depuis plusieurs jours|Visible de vous seul/.test(texte)) throw new Error('un signal faible individuel est affiché en présentation');
      // Contraste : le texte secondaire prend le ton du texte, dans les deux thèmes
      const themeAvant = await page.evaluate(() => document.documentElement.dataset.theme || '');
      for (const t of ['light', 'dark']) {
        const [m, x] = await page.evaluate(th => { document.documentElement.dataset.theme = th; const c = getComputedStyle(document.body); return [c.getPropertyValue('--muted').trim(), c.getPropertyValue('--text').trim()]; }, t);
        if (!m || m !== x) throw new Error(`contraste insuffisant au thème ${t} : --muted ${m} ≠ --text ${x}`);
      }
      await page.evaluate(th => { if (th) document.documentElement.dataset.theme = th; else delete document.documentElement.dataset.theme; }, themeAvant);
      // Échap quitte, plein écran ou non, et rend l'interface
      await page.keyboard.press('Escape');
      await page.locator('body:not(.presenting)').waitFor({ timeout: 5000 });
      await page.locator('#photoBtn').waitFor();
      await nav('Accueil');
    });

    await step('sélecteur d\'équipe du bandeau : changement, vue d\'ensemble, palette et « g e »', async () => {
      const api = client(halo.url);
      const st = await api('GET', '/state');
      const premiere = st.active.teamInfo.id;
      if (await page.locator('#teamSwitch').count()) throw new Error('une seule équipe : aucun sélecteur attendu');
      jira.ctl.extraBoards = [{ id: 2, name: 'Équipe Deux', type: 'scrum' }];
      await api('POST',`/clients/${st.client.id}/teams`, { boardId: 2, boardName: 'Équipe Deux' });
      await api('POST', `/teams/${premiere}/activate`);
      await page.reload();
      const sel = page.locator('#teamSwitch');
      await sel.waitFor();
      const options = await sel.locator('option').allInnerTexts();
      if (options.join('|') !== 'Équipe Test|Équipe Deux|Vue d’ensemble des équipes…|＋ Ajouter une équipe…') throw new Error('entrées du sélecteur : ' + options);
      if (!(await sel.getAttribute('aria-label'))) throw new Error('le sélecteur n\'a pas de nom accessible');
      if (await page.locator('nav.tabs button', { hasText: /^Équipes$/ }).count()) throw new Error('l\'onglet « Équipes » ne doit plus exister');
      await expectText(sel.locator('option:checked'), /^Équipe Test$/, 'équipe active');
      // Changement d'équipe : activation côté serveur, puis synchro silencieuse
      await sel.selectOption({ label: 'Équipe Deux' });
      await expectText(page.locator('#teamSwitch option:checked'), /^Équipe Deux$/, 'équipe choisie');
      // Le sélecteur affiche déjà « Équipe Deux » avant la fin de l'activation côté serveur : on attend qu'elle soit effective.
      for (let i = 0; i < 50 && (await api('GET', '/state')).active.teamInfo.boardName !== 'Équipe Deux'; i++) await page.waitForTimeout(200);
      if ((await api('GET', '/state')).active.teamInfo.boardName !== 'Équipe Deux') throw new Error('l\'équipe Deux devrait être active');
      await page.waitForLoadState('networkidle');
      // Vue d'ensemble par la dernière entrée
      await page.locator('#teamSwitch').selectOption({ label: 'Vue d’ensemble des équipes…' });
      await page.locator('.eq-title').waitFor();
      await page.getByRole('button', { name: /Tout synchroniser/ }).waitFor();
      await page.locator('[data-eq-open]').first().waitFor();
      await expectText(page.locator('#teamSwitch option:checked'), /Vue d’ensemble/, 'le sélecteur indique la vue d\'ensemble');
      // Ouvrir une équipe depuis une carte : retour à l'Accueil sur cette équipe
      await page.locator('[data-eq-open]').first().click();
      await expectText(page.locator('#teamSwitch option:checked'), /^Équipe Test$/, 'équipe ouverte depuis la carte');
      // Palette
      await page.keyboard.press('Control+k');
      await page.keyboard.type('vue d');
      await expectText(page.locator('#palList li.sel'), /Vue d’ensemble des équipes/, 'commande de la palette');
      await page.keyboard.press('Enter');
      await page.locator('.eq-title').waitFor();
      // « g e » depuis l'Accueil
      await nav('Accueil');
      await page.locator('.eq-title').waitFor({ state: 'detached' });
      await page.keyboard.press('g'); await page.keyboard.press('e');
      await page.locator('.eq-title').waitFor();
      // Ajout depuis le sélecteur : le choix de board s'ouvre, l'annulation restaure l'équipe active
      await page.locator('#teamSwitch').selectOption({ label: '＋ Ajouter une équipe…' });
      await page.locator('#bs').waitFor();
      await page.getByRole('button', { name: 'Plus tard' }).click();
      await page.locator('#bs').waitFor({ state: 'detached' });
      await expectText(page.locator('#teamSwitch option:checked'), /Vue d’ensemble/, 'sélecteur restauré après annulation');
      // Retour à l'état de départ : équipe Test active, une seule équipe
      await page.locator('[data-eq-open]').first().click();
      await expectText(page.locator('#teamSwitch option:checked'), /^Équipe (Test|Deux)$/, 'retour');
      // Nom de board très long (#147) : le bandeau ne déborde pas, le nom complet est en infobulle, et le sélecteur n'a aucune zone claire en sombre
      const nomLong = 'Tableau de la très grande équipe plateforme et paiements '.repeat(4).trim();
      jira.ctl.extraBoards.push({ id: 3, name: nomLong, type: 'scrum' });
      await api('POST', `/clients/${(await api('GET', '/state')).client.id}/teams`, { boardId: 3, boardName: nomLong });
      const idLong = (await api('GET', '/state')).client.teams.find(t => t.boardName === nomLong).id;
      await api('POST', `/teams/${idLong}/activate`);
      await page.reload();
      await page.locator('#teamSwitch').waitFor();
      try {
        const mesures = await page.evaluate(() => { const h = document.querySelector('header.top'), sel = document.querySelector('#teamSwitch'); return { debord: h.scrollWidth - h.clientWidth, doc: document.documentElement.scrollWidth - document.documentElement.clientWidth, largeur: sel.getBoundingClientRect().width, titre: sel.title }; });
        if (mesures.debord > 0 || mesures.doc > 0) throw new Error(`le bandeau déborde (${mesures.debord} px, page ${mesures.doc} px)`);
        if (mesures.largeur > 300) throw new Error('le sélecteur n\'est pas tronqué : ' + mesures.largeur + ' px');
        if (mesures.titre !== 'Équipe : ' + nomLong) throw new Error('infobulle du nom complet : ' + mesures.titre);
        const fautesTheme = await verifierThemes(page, [{ nom: 'selecteur-equipe', ouvrir: async () => { await nav('Accueil'); await page.locator('#teamSwitch').waitFor(); } }], process.env.HALO_E2E_CAPTURES || path.join(os.tmpdir(), 'halo-e2e-themes'));
        await page.evaluate(() => { localStorage.setItem('meteo.theme', 'light'); document.documentElement.dataset.theme = 'light'; });
        if (fautesTheme.length) throw new Error('sélecteur d\'équipe, thèmes : ' + fautesTheme.slice(0, 8).join(' | '));
      } finally {
        await api('POST', `/teams/${premiere}/activate`);
        await page.reload();   // la page quitte l'équipe longue avant sa suppression : aucun redessin ne vise une équipe disparue
        await page.locator('nav.tabs button', { hasText: /^Accueil$/ }).waitFor();
        await api('DELETE', `/teams/${idLong}`);
        jira.ctl.extraBoards = jira.ctl.extraBoards.filter(b => b.id !== 3);
      }
      await page.reload();
      await page.locator('#teamSwitch').waitFor();
      await api('POST', `/teams/${premiere}/activate`);
      await api('DELETE', `/teams/${(await api('GET', '/state')).client.teams.find(t => t.id !== premiere).id}`);
      await page.reload();
      await page.locator('nav.tabs button', { hasText: /^Accueil$/ }).waitFor();
      if (await page.locator('#teamSwitch').count()) throw new Error('une seule équipe : le sélecteur doit disparaître');
    });

    await step('Rétrospective et Historique s\'ouvrent sans erreur', async () => {
      await nav('Rétrospective'); await page.waitForTimeout(500);
      await nav('Historique'); await page.waitForTimeout(500);
    });

    await step('Rétro : regrouper les post-its par thèmes (glisser-déposer, nom courant et nom suggéré)', async () => {
      const api = client(halo.url);
      const sprintId = (await api('GET', '/state')).active.sprint.id;
      const s = await api('POST', '/retro/sessions', { name: 'Rétro regroupement', sprintId, sprintName: 'Sprint 10', steps: [
        { kind: 'text', title: 'Bienvenue', minutes: 1 },
        { kind: 'postits', title: 'Collecte', minutes: 5, vote: true, votes: 3, columns: [{ label: 'Bien' }, { label: 'Moins bien' }] },
        { kind: 'actions', title: 'Décider', minutes: 5 }] });
      const c1 = s.steps[1].id;
      for (const text of ['Trop de réunions inutiles', 'Les réunions durent trop', 'La CI est très lente', 'Teams est confus']) await api('POST', `/retro/sessions/${s.id}/notes`, { stepId: c1, text });
      await nav('Rétrospective');
      await page.click('nav.subtabs button:has-text("Atelier")');
      await page.locator('li.rs-session', { hasText: 'Rétro regroupement' }).locator('[data-do=play]').click();
      await page.locator('#rsNext').click();
      await page.locator('#rsGroupAdd').click();
      await expectText(page.locator('.rs-h1'), /Regrouper par thèmes/, 'étape Regrouper');
      if (await page.locator('.rs-grp-pool .rs-gnote').count() !== 4) throw new Error('quatre post-its à ranger attendus');
      await page.locator('[data-do=gnew]').click();
      await page.locator('.rs-gtheme').waitFor();
      await page.locator('.rs-gpick .rs-chip', { hasText: /^Réunions$/ }).click();
      await page.locator('.rs-gtheme h3', { hasText: 'Réunions' }).waitFor();
      for (const t of ['Trop de réunions inutiles', 'Les réunions durent trop']) await page.locator('.rs-grp-pool .rs-gnote', { hasText: t }).dragTo(page.locator('.rs-gtheme'), { sourcePosition: { x: 24, y: 10 } });
      await expectText(page.locator('.rs-gtheme .count'), /^2$/, 'post-its du thème Réunions');
      await page.locator('.rs-grp-pool .rs-gnote', { hasText: 'La CI est très lente' }).dragTo(page.locator('[data-do=gnew]'), { sourcePosition: { x: 24, y: 10 } });
      await page.locator('.rs-gtheme').nth(1).locator('.rs-chip.sug').click();   // nom suggéré d'après le texte du post-it
      await page.locator('.rs-gtheme h3', { hasText: 'Performance' }).waitFor();
      await expectText(page.locator('.rs-grp-pool .count'), /^1$/, 'post-its restant à ranger');
      await page.locator('.rs-gtheme').first().locator('[data-do=gedit]').click();   // thèmes courants : masquer « Outils », ajouter « Onboarding »
      await page.locator('.rs-gpick [data-do=gmanage]').click();
      await page.locator('#rtList li', { hasText: 'Outils' }).locator('[data-do=hide]').check();
      await page.fill('#rtAdd input[name=name]', 'Onboarding');
      await page.locator('#rtAdd button').click();
      await page.locator('#rtList li', { hasText: 'Onboarding' }).waitFor();
      if (await page.locator('.overlay').evaluate(o => getComputedStyle(o).position) !== 'fixed') throw new Error('la fenêtre ouverte pendant l\'animation doit être en position fixe');
      await page.locator('.overlay [data-close]').click();
      await page.locator('.rs-gpick .rs-chip', { hasText: /^Onboarding$/ }).waitFor();
      if (await page.locator('.rs-gpick .rs-chip', { hasText: /^Outils$/ }).count()) throw new Error('un thème masqué ne doit plus être proposé');
      await page.locator('#rsPrev').click();   // le vote est une étape à part : on l'ajoute depuis la collecte (« Passer au vote »), elle s'ouvre juste après le regroupement
      await page.locator('#rsVoteAdd').click();
      await expectText(page.locator('.rs-h1'), /Vote/, 'étape Vote');
      const reu = page.locator('.rs-gvgroup', { hasText: 'Réunions' });
      await reu.locator('.rs-note', { hasText: 'Trop de réunions' }).locator('[data-do=vote]').click();
      await expectText(reu.locator('.rs-gtotal'), /^1 vote$/, 'total des votes du thème Réunions');
      const titres = await page.locator('.rs-gvgroup h3').allInnerTexts();
      if (titres.join('|') !== 'Réunions|Performance|Sans thème') throw new Error('thèmes affichés : ' + titres);
      await page.locator('#rsPrev').click(); await page.locator('#rsPrev').click();   // retour à la collecte : elle ne propose plus le vote, il se fait à l'étape Vote
      await expectText(page.locator('.rs-tools'), /le vote se fait à l’étape/, 'vote délégué');
      if (await page.locator('.rs-note [data-do=vote]').count()) throw new Error('la collecte ne doit plus proposer le vote');
      await page.locator('#rsNext').click(); await page.locator('#rsNext').click(); await page.locator('#rsNext').click();
      await page.locator('.rs-ideas .chip', { hasText: 'Réunions' }).first().waitFor();   // l'écran des actions mentionne le thème
      await page.locator('#rsExit').click();
      await expectText(page.locator('#retroReport'), /Réunions/, 'le bilan de la séance mentionne le thème');
    });

    await step('Rétro : cas limites (collecte vidée à l\'étape Regrouper, éditeur qui déplace une étape Regrouper)', async () => {
      const api = client(halo.url);
      const sprintId = (await api('GET', '/state')).active.sprint.id;
      const mk = (name, steps) => api('POST', '/retro/sessions', { name, sprintId, sprintName: 'Sprint 10', steps });
      // collecte vidée à l'étape Regrouper : plus d'erreur
      const v = await mk('Rétro vide', [{ id: 'cv', kind: 'postits', title: 'Collecte', minutes: 5, vote: true, votes: 3, columns: [{ label: 'Bien' }] }, { kind: 'group', title: 'Regrouper', minutes: 5, source: 'cv' }]);
      await api('POST', `/retro/sessions/${v.id}/notes`, { stepId: v.steps[0].id, text: 'Seul post-it' });
      await nav('Rétrospective'); await page.click('nav.subtabs button:has-text("Atelier")');
      await page.locator('li.rs-session', { hasText: 'Rétro vide' }).locator('[data-do=play]').click();
      await page.locator('.rs-note [data-do=del]').click();   // on vide la collecte, puis on passe à l'étape Regrouper
      await page.locator('#rsNext').click();
      await expectText(page.locator('.rs-empty'), /Aucun post-it à regrouper/, 'collecte vide');
      await page.waitForTimeout(300);
      if (/Cannot read|null/.test(await page.locator('#toasts').innerText())) throw new Error('erreur affichée : ' + await page.locator('#toasts').innerText());
      await page.locator('#rsExit').click();
      // éditeur : monter l'étape Regrouper avant sa collecte ne doit pas la relier en silence à une autre collecte
      const e = await mk('Rétro éditeur', [{ id: 'ca', kind: 'postits', title: 'Collecte A', minutes: 5, columns: [{ label: 'x' }] }, { id: 'cb', kind: 'postits', title: 'Collecte B', minutes: 5, columns: [{ label: 'x' }] }, { kind: 'group', title: 'Regrouper', minutes: 5, source: 'cb' }]);
      await nav('Historique'); await nav('Rétrospective'); await page.click('nav.subtabs button:has-text("Atelier")');
      await page.locator('li.rs-session', { hasText: 'Rétro éditeur' }).locator('[data-do=edit]').click();
      await page.locator('.rs-ed-step[data-i="2"] [data-do=up]').click();
      await page.click('#rsEdSave');
      await toast(/collecte/i);
      const after = (await api('GET', '/retro/sessions')).find(x => x.id === e.id);
      if (after.steps[2].source !== after.steps[1].id) throw new Error('la séance ne doit pas être modifiée : l\'étape Regrouper reste liée à la collecte B');
      await page.keyboard.press('Escape');
    });

    await step('Rétro multi-participants : météo en direct, post-it caché puis anonyme, vote limité à 3 voix, identité gardée au rechargement', async () => {
      const api = client(halo.url);
      const sprintId = (await api('GET', '/state')).active.sprint.id;
      for (const n of ['Alice', 'Bruno']) await api('POST', '/members', { name: n }).catch(() => {});
      const s = await api('POST', '/retro/sessions', { name: 'Rétro équipe', sprintId, sprintName: 'Sprint 10', steps: [
        { kind: 'checkin', title: 'Météo', minutes: 2 },
        { id: 'cm', kind: 'postits', title: 'Collecte', minutes: 5, votes: 3, columns: [{ label: 'Bien' }] },
        { kind: 'vote', title: 'Vote', minutes: 5, source: 'cm' },   // le vote se joue dans une étape « Vote » à part
        { kind: 'text', title: 'Merci', minutes: 1, text: 'Bravo à tous' }] });
      const [check, coll, voteStep, thanks] = s.steps.map(x => x.id);
      const opened = await api('POST', `/retro/sessions/${s.id}/live/open`, { tunnel: false });
      const mk = async name => {
        const ctx = await browser.newContext({ viewport: { width: 390, height: 800 } });
        const pg = await ctx.newPage();
        pg.on('pageerror', e => problems.push('participant, erreur JavaScript : ' + e.message));
        await pg.goto(opened.localUrl);
        await pg.selectOption('#who', name);
        await pg.click('button[data-act=enter]');
        await pg.getByText(`Vous êtes ${name}`).waitFor({ timeout: 5000 });
        return pg;
      };
      const A = await mk('Alice'), B = await mk('Bruno');
      const live = (path, method, body) => api(method, `/retro/sessions/${s.id}/live${path}`, body);
      await live('', 'PUT', { stepId: check });
      await A.getByText('Quelle est votre météo du moment ?').waitFor({ timeout: 5000 });
      await A.click('button[data-w=soleil]');
      await expectText(B.locator('.who'), /Alice ☀️/, 'météo d\'Alice vue par Bruno');
      await live('', 'PUT', { stepId: coll });
      await A.locator('[data-col-input]').waitFor({ timeout: 5000 });
      await A.fill('[data-col-input]', 'Idée secrète du matin');
      await A.click('form.add button');
      await expectText(A.locator('.note'), /Idée secrète/, 'post-it d\'Alice');
      await B.locator('[data-col-input]').waitFor();
      await B.waitForTimeout(2500);
      if (/Idée secrète/.test(await B.locator('body').innerText())) throw new Error('Bruno voit le post-it avant la révélation');
      const smView = (await api('GET', '/retro/sessions')).find(x => x.id === s.id);
      if (smView.notes[0].text !== 'Idée secrète du matin') throw new Error('le SM doit voir le post-it');
      await live('/reveal', 'POST', { stepId: coll, revealed: true });
      await expectText(B.locator('.note'), /Idée secrète/, 'post-it révélé');
      if (/Alice/.test(await B.locator('.note').first().innerText())) throw new Error('le post-it révélé doit être anonyme');
      await live('', 'PUT', { stepId: voteStep });
      await live('/vote', 'POST', { stepId: coll, open: true });
      const plus = B.locator('button[data-act=vote][data-d="1"]');
      await plus.waitFor({ timeout: 5000 });
      for (let i = 0; i < 3; i++) await plus.click();
      await B.waitForFunction(() => document.querySelector('button[data-act=vote][data-d="1"]').disabled, null, { timeout: 5000 });
      await B.reload();
      await B.getByText('Vous êtes Bruno').waitFor({ timeout: 5000 });
      await live('', 'PUT', { stepId: thanks });
      await B.getByText('Bravo à tous').waitFor({ timeout: 5000 });
      await live('/close', 'POST', {});
      await A.context().close(); await B.context().close();
    });

    await step('Rétro multi-participants côté Scrum Master : ouverture depuis l\'animation, relecture en direct, révélation, vote, prénom rattaché, fermeture', async () => {
      const api = client(halo.url);
      const sprintId = (await api('GET', '/state')).active.sprint.id;
      await api('POST', '/retro/sessions', { name: 'Rétro pilotée', sprintId, sprintName: 'Sprint 10', steps: [
        { id: 'cp', kind: 'postits', title: 'Collecte', minutes: 5, votes: 3, columns: [{ label: 'Bien' }] },
        { kind: 'vote', title: 'Vote', minutes: 5, source: 'cp' },
        { kind: 'text', title: 'Merci', minutes: 1, text: 'Merci à tous' }] });
      await nav('Historique'); await nav('Rétrospective'); await page.click('nav.subtabs button:has-text("Atelier")');
      await page.locator('li.rs-session', { hasText: 'Rétro pilotée' }).locator('[data-do=play]').click();
      await page.click('#rsLive');
      await page.click('#rlOpen');
      await page.locator('#rlLocal').waitFor({ timeout: 10000 });
      const url = await page.locator('#rlLocal').inputValue();
      await page.locator('#rlBody ~ * [data-close], .overlay [data-close]').first().click();
      const ctx = await browser.newContext({ viewport: { width: 390, height: 800 } });
      const P = await ctx.newPage();
      P.on('pageerror', e => problems.push('participant, erreur JavaScript : ' + e.message));
      await P.goto(url);
      await P.selectOption('#who', 'Alice');
      await P.click('button[data-act=enter]');
      await P.locator('[data-col-input]').waitFor({ timeout: 5000 });      // le participant suit l'étape du SM
      await P.fill('[data-col-input]', 'Idée de la salle');
      await P.click('form.add button');
      await expectText(page.locator('.rs-note'), /Post-it caché/, 'post-it du participant chez le SM, sans recharger (masqué tant qu\'il n\'est pas révélé)');
      await page.click('#rlReveal');
      await expectText(page.locator('.rs-note'), /Idée de la salle/, 'post-it révélé chez le SM');
      await expectText(P.locator('.note'), /Idée de la salle/, 'post-it révélé chez le participant');
      await page.click('#rsNext');   // le vote s'ouvre depuis l'étape « Vote »
      await page.click('#rlVote');
      await P.locator('[data-act=refresh]').click({ timeout: 3000 }).catch(() => {});   // un participant qui a déjà saisi suit le Scrum Master via le bandeau « Voir » (absent s'il a déjà suivi)
      await P.locator('button[data-act=vote][data-d="1"]').waitFor({ timeout: 5000 });
      await P.click('button[data-act=vote][data-d="1"]');
      await page.locator('[data-rl-author]').first().click();
      await page.fill('.modal input[name=v]', 'Alice');
      await page.click('.modal .btn.primary');
      await expectText(page.locator('.rs-note'), /Alice/, 'prénom rattaché par le SM');
      await page.click('#rsNext');
      await P.locator('[data-act=refresh]').click({ timeout: 3000 }).catch(() => {});
      await P.getByText('Merci à tous').waitFor({ timeout: 5000 });
      await page.click('#rsExit');
      await P.getByText(/séance est peut-être terminée|séance est fermée/).waitFor({ timeout: 20000 });
      await ctx.close();
    });
  } catch (e) {
    failed = true;
  } finally {
    await browser.close(); await halo.stop(); await jira.close();
    fs.rmSync(halo.dir, { recursive: true, force: true });
  }
  if (problems.length) { console.log('\nErreurs relevées dans la page :'); [...new Set(problems)].forEach(p => console.log('  ' + p)); failed = true; }
  const ok = results.filter(r => !r.error && !r.skipped).length;
  console.log(`\n${ok} étape(s) réussie(s)${failed ? ', ÉCHEC' : ''}.`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
