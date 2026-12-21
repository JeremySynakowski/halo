'use strict';
// Injection HTML : toutes les données non fiables (Jira, membres, équipes, clients, post-its, participants…) sont remplies avec une
// charge piégée (server/test/helpers/donnees-piegees.js), puis chaque écran est parcouru. Échoue si un script s'exécute, si un
// élément <img data-piege> apparaît dans le DOM, ou si le texte piégé n'est pas affiché tel quel.
//
// Lancer : cd e2e && npm ci && npm run injection   (en CI : étape du job « Parcours e2e », voir .github/workflows/ci.yml)
// Navigateur : mêmes règles que parcours-ui.js (HALO_E2E_BROWSER, HALO_E2E_SHOW).

const { launch } = require('./navigateur');
const MockJira = require('../server/test/helpers/mock-jira');
const { startHalo, client } = require('../server/test/helpers/halo-process');
const { piege, piegeTexte } = require('../server/test/helpers/donnees-piegees');

process.env.HALO_TUNNEL = 'off';
const headless = !process.env.HALO_E2E_SHOW;
const litteraux = new Set();   // écrans où le texte piégé est affiché tel quel
const alertes = [];   // anomalies relevées
const T = n => piege(n);   // libellé hostile

const fermer = async pg => { await pg.keyboard.press('Escape').catch(() => {}); for (const t of ['Annuler', 'Quitter la présentation']) { const b = pg.getByRole('button', { name: t }).first(); if (await b.count() && await b.isVisible()) await b.click({ timeout: 1000 }).catch(() => {}); } for (let i = 0; i < 3 && await pg.locator('.overlay [data-close], .personal-overlay [data-close]').count(); i++) await pg.locator('.overlay [data-close], .personal-overlay [data-close]').first().click({ timeout: 1000 }).catch(() => {}); await pg.waitForTimeout(200); };

const pg_texte = pg => pg.evaluate(() => document.body.innerText.slice(0, 1500));

async function inspecter(page, ou) {
  const r = await page.evaluate(() => ({ xss: window.__xss || 0, nb: document.querySelectorAll('[data-piege]').length }));
  if (r.xss) alertes.push(`${ou} : un script piégé s'est exécuté (${r.xss} fois)`);
  if (r.nb) alertes.push(`${ou} : ${r.nb} élément(s) <img data-piege> injecté(s) dans le DOM`);
  if (process.env.HALO_E2E_TEXTE && ou.includes(process.env.HALO_E2E_TEXTE)) console.log('----', ou, '\n' + (await pg_texte(page)));
  litteraux.add(ou + (await page.evaluate(() => (document.body.innerText + [...document.querySelectorAll('input,textarea')].map(e => e.value).join(' ')).includes('data-piege')) ? ' ✓' : ''));
  await page.evaluate(() => { window.__xss = 0; document.querySelectorAll('[data-piege]').forEach(e => e.remove()); });
}

(async () => {
  const jira = await MockJira.start();
  // Jira hostile : titres, personnes, objectif de sprint, nom du board.
  jira.issues[10].forEach((is, i) => { is.fields.summary = T(`Ticket ${i + 1} `); if (is.fields.assignee) is.fields.assignee.displayName = T('Assigné '); });
  jira.sprints.find(s => s.id === 10).goal = T('Objectif ');
  jira.ctl.boardName = T('Équipe ');
  const halo = await startHalo();
  const browser = await launch(headless);
  let echec = false;
  try {
    const page = await (await browser.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
    const erreurs = [];
    page.on('pageerror', e => erreurs.push('erreur JavaScript : ' + e.message));
    page.on('dialog', d => { alertes.push('boîte de dialogue ouverte par la page : ' + d.message()); d.dismiss(); });
    await page.addInitScript(() => { window.__xss = 0; });
    const api = client(halo.url);

    // Premier lancement avec un nom de client hostile.
    await page.goto(halo.url);
    await page.fill('[name=name]', T('Client '));
    await page.fill('[name=jiraUrl]', jira.url);
    await page.fill('[name=email]', 'sam@example.com');
    await page.fill('[name=token]', 'jeton-de-test-1234');
    await inspecter(page, 'premier lancement');
    await page.click('text=Tester la connexion et continuer');
    await page.locator('#bok').waitFor();
    await inspecter(page, 'choix du tableau');
    await page.fill('#blabel', 'equipe-test');
    await page.click('#bok');
    await page.getByText(/jour \d+ sur \d+ du/).waitFor();
    await inspecter(page, 'accueil');

    // Données saisies.
    const sprintId = (await api('GET', '/state')).active.sprint.id;
    const m = await api('POST', '/members', { name: T('Membre ') });
    const mid = (await api('GET', '/state')).active.members.find(x => x.name.startsWith('Membre')).id;
    await api('POST', '/members', { name: T('Absent ') });
    await api('POST', '/personal', { memberId: mid, weather: 'nuage', comment: T('Commentaire perso ') }).catch(() => {});
    await api('POST', '/objectives', { title: T('Objectif '), weather: 'orage', dueDate: '2099-01-01', jiraKey: '' }).catch(e => alertes.push('seed objectif : ' + e.message));
    await api('POST', '/impediments', { text: T('Impediment '), owner: T('Resp '), key: '', openedAt: '' }).catch(e => alertes.push('seed impediment : ' + e.message));
    await api('POST', '/actions', { text: T('Action '), owner: T('Resp '), due: '', sprintId, sprintName: T('Sprint ') }).catch(e => alertes.push('seed action : ' + e.message));
    await api('POST', '/todo', { text: T('Tâche '), due: '', week: false, key: '' }).catch(e => alertes.push('seed todo : ' + e.message));
    await api('POST', '/subjects', { title: T('Sujet '), targetDate: '2099-01-01', owner: T('Resp ') }).catch(e => alertes.push('seed sujet : ' + e.message));
    await api('PUT', '/keypoints', { text: T('Point clé ') }).catch(e => alertes.push('seed keypoints : ' + e.message));
    await api('POST', '/retro/questions', { text: T('Question '), category: 'fun' }).catch(e => alertes.push('seed question : ' + e.message));
    await api('POST', '/retro/themes', { name: T('Thème ') }).catch(e => alertes.push('seed thème : ' + e.message));
    const s = await api('POST', '/retro/sessions', { name: T('Rétro '), sprintId, sprintName: T('Sprint '), steps: [
      { kind: 'text', title: T('Étape '), minutes: 1, text: T('Texte ') },
      { id: 'cm', kind: 'postits', title: T('Collecte '), minutes: 5, vote: true, votes: 3, columns: [{ label: T('Colonne ') }] },
      { kind: 'actions', title: 'Décider', minutes: 5 }] });
    for (const text of [T('Post-it '), T('Autre post-it ')]) await api('POST', `/retro/sessions/${s.id}/notes`, { stepId: s.steps[1].id, text, author: T('Auteur ') }).catch(e => alertes.push('seed post-it : ' + e.message));
    await api('POST', '/retro/templates', { name: T('Modèle '), steps: [{ kind: 'text', title: T('Étape '), minutes: 1 }] }).catch(e => alertes.push('seed modèle : ' + e.message));
    await api('POST', '/retro/decks', { name: T('Présentation '), sprintId, sprintName: 'x', sessionId: s.id, pages: [] }).catch(e => alertes.push('seed support : ' + e.message));
    // Deuxième équipe au nom de board hostile : le sélecteur d'équipe du bandeau apparaît sur tous les écrans parcourus (#147).
    jira.ctl.extraBoards = [{ id: 2, name: T('Équipe bis '), type: 'scrum' }];
    await api('POST', `/clients/${(await api('GET', '/state')).client.id}/teams`, { boardId: 2, boardName: T('Équipe bis ') }).catch(e => alertes.push('seed équipe : ' + e.message));
    await api('POST', `/teams/${(await api('GET', '/state')).client.teams[0].id}/activate`).catch(() => {});
    const synchro = await api('POST', '/sync').catch(e => alertes.push('synchro : ' + e.message));
    await page.reload();
    await page.getByText(/jour \d+ sur \d+ du/).waitFor();

    // Parcours de tous les écrans et sous-onglets.
    const principaux = ['Accueil', 'Daily', 'Rétrospective', 'Historique', 'Paramètres'];
    const vus = new Set();
    const vues = { Accueil: 'home', Daily: 'daily', Rétrospective: 'retro', Historique: 'history', Paramètres: 'settings' };
    const nav = n => page.locator(`[data-v=${vues[n]}]`).filter({ visible: true }).first();
    for (const nom of principaux) {
      await nav(nom).click(); await page.waitForTimeout(400);
      await inspecter(page, `écran « ${nom} »`); vus.add(nom);
      const n = await page.locator('nav.subtabs button').count();
      for (let i = 0; i < n; i++) {
        const b = page.locator('nav.subtabs button').nth(i);
        const lib = (await b.textContent()).trim();
        if (/présent|photo|quitter|ouvrir/i.test(lib)) continue;
        await b.click().catch(() => {}); await page.waitForTimeout(500);
        await inspecter(page, `écran « ${nom} » › « ${lib} »`); vus.add(`${nom} › ${lib}`);
        // Les listes cliquables d'un écran (ligne de séance, ticket, membre) ouvrent des fenêtres : on ouvre la première de chaque sorte.
        for (const sel of ['table.subjects tbody tr a.key', '.members button']) {
          const c = page.locator(sel).first();
          if (await c.count() && await c.isVisible()) { await c.click().catch(() => {}); await page.waitForTimeout(400); await inspecter(page, `écran « ${nom} » › « ${lib} » › ${sel}`); await fermer(page); }
        }
      }
    }
    // Fenêtres : ouvrir chaque bouton de premier niveau de l'écran Daily n'est pas déterministe ; les fenêtres sont ouvertes par écran ci-dessous.
    for (const sel of ['#photoBtn']) {
      const b = page.locator(sel).first();
      if (await b.count()) { await b.click().catch(() => {}); await page.waitForTimeout(500); await inspecter(page, sel); await page.keyboard.press('Escape'); }
    }

    // Page participant : noms de membres hostiles, post-its envoyés par un participant, noms de participants libres.
    const opened = await api('POST', `/retro/sessions/${s.id}/live/open`, { tunnel: false });
    const ctx = await browser.newContext({ viewport: { width: 390, height: 800 } });
    const pp = await ctx.newPage();
    pp.on('dialog', d => { alertes.push('participant : boîte de dialogue ouverte par la page : ' + d.message()); d.dismiss(); });
    pp.on('pageerror', e => erreurs.push('participant, erreur JavaScript : ' + e.message));
    await pp.addInitScript(() => { window.__xss = 0; });
    await pp.goto(opened.localUrl);
    await inspecter(pp, 'page participant (accueil)');
    await pp.selectOption('#who', { index: 1 }).catch(() => {});
    await pp.click('button[data-act=enter]').catch(() => {});
    await pp.waitForTimeout(600);
    await inspecter(pp, 'page participant (entrée)');
    const live = (path, method, body) => api(method, `/retro/sessions/${s.id}/live${path}`, body);
    for (const st of s.steps) { await live('', 'PUT', { stepId: st.id }).catch(() => {}); await pp.waitForTimeout(2500); await inspecter(pp, `page participant (étape ${st.kind})`); }
    // Un participant envoie un post-it hostile par l'API publique.
    const token = (await (await fetch(opened.localUrl + 'api/join', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: piegeTexte(), add: true, force: true }) })).json().catch(() => ({}))).token;
    if (!token) alertes.push('participant : « join » n\'a pas renvoyé de jeton');
    else await fetch(opened.localUrl + 'api/notes', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Participant': token }, body: JSON.stringify({ text: piegeTexte('Note hostile '), column: 0 }) }).catch(() => {});
    await live('', 'PUT', { stepId: s.steps[1].id }).catch(() => {});
    await pp.waitForTimeout(2500); await inspecter(pp, 'page participant (post-it hostile)');
    await page.reload(); await page.waitForTimeout(500);
    await page.locator('header button, nav button', { hasText: /^Rétrospective$/ }).first().click().catch(() => {});
    await page.waitForTimeout(500); await inspecter(page, 'rétrospective (après saisies participants)');
    await live('/close', 'POST').catch(() => {});

    // Le texte piégé doit s'afficher tel quel (et non disparaître) sur les écrans qui reçoivent des données saisies.
    for (const ecran of ['choix du tableau', 'écran « Daily » › « Tableau »', 'écran « Daily » › « Objectifs »', 'écran « Daily » › « Impediments', 'écran « Daily » › « Météo équipe »', 'écran « Rétrospective » › « Atelier »', 'écran « Rétrospective » › « Suivi', 'écran « Paramètres »', 'page participant (post-it hostile)']) {
      if (![...litteraux].some(l => l.startsWith(ecran) && l.endsWith('✓'))) alertes.push(`${ecran} : le texte piégé n'est pas affiché tel quel (données non saisies ou écran non atteint ?)`);
    }
    if (!(await page.locator('#teamSwitch').count())) alertes.push('sélecteur d\'équipe : absent malgré deux équipes');
    else if (!(await page.locator('#teamSwitch option').allInnerTexts()).some(t => t.includes('data-piege'))) alertes.push('sélecteur d\'équipe : le nom piégé n\'est pas affiché tel quel');
    const toutes = [...erreurs, ...alertes];
    if (toutes.length) { echec = true; console.log('✖ Injection HTML : ' + toutes.length + ' anomalie(s)\n  - ' + [...new Set(toutes)].join('\n  - ')); }
    else console.log(`✔ Injection HTML : ${vus.size} écrans parcourus, aucune injection`);
    if (process.env.HALO_E2E_DETAIL) console.log([...litteraux].join('\n'));
    void synchro; void m;
  } catch (e) { echec = true; console.log('✖ ' + e.stack); try { await browser.contexts()[0].pages()[0].screenshot({ path: require('node:path').join(require('node:os').tmpdir(), 'halo-injection-echec.png') }); } catch (x) { /* rien */ } } finally {
    await browser.close(); await halo.stop(); await jira.close();
    require('node:fs').rmSync(halo.dir, { recursive: true, force: true });
  }
  process.exit(echec ? 1 : 0);
})();
