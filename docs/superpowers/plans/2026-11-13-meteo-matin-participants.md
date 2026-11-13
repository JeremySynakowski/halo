# Météo du matin ouverte aux participants — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** Un bouton « Ouvrir aux participants » dans Daily → Météo équipe ouvre, via le tunnel gratuit existant, une séance où chaque membre saisit uniquement sa météo du matin, sans voir celle des autres.

**Architecture :** on généralise la séance ouverte existante (`LiveControl`, `ParticipantServer`, page participant) pour qu'elle serve deux types : `retro` (inchangé) et `daily`. L'état d'une séance daily vit dans `t.daily.live` (même forme que `s.live`, donc `live.js` fonctionne tel quel avec `t.daily` à la place de la séance). Le rollover quotidien de `logic.js` remplace `t.daily` : l'ouverture expire donc avec la journée.

**Tech Stack :** Node ≥ 22.15 sans dépendance npm, `node --test`, front JavaScript vanilla, textes en français.

**Spec :** `docs/superpowers/specs/2026-11-13-meteo-matin-participants-design.md` (et, pour le socle, `docs/superpowers/specs/2026-11-10-retro-multi-participants-design.md`).

## Global Constraints

- Application locale, aucune dépendance npm ; serveur du SM sur `127.0.0.1`, jamais derrière le tunnel.
- Un participant ne reçoit **jamais** de donnée d'un autre membre (ni `t.daily.personal` complet, ni `keyPoints`, ni objectifs).
- Liste blanche de routes participant ; tout le reste = le même 404 que « mauvais code ».
- Une seule séance ouverte à la fois (tunnel unique), rétro ou daily.
- Fermeture : bouton, **prise de la photo du jour** (validé), changement de journée, redémarrage de Halo.
- Les séances de rétro et l'import Excel existants restent inchangés.
- Version : `package.json` passe à **2.7.0** dans la même branche ; étiquette `v2.7.0` après fusion.
- Travailler dans une branche `meteo-matin-participants` (pas sur `main`).

## Review Focus

- Participant inconnu / jeton absent sur `state` et `daily` → 401, rien renvoyé.
- Route de rétro (`notes`, `vote`, `roti`, `checkin`) appelée sur une séance daily, et `daily` sur une séance de rétro → 404.
- `needHelp: true` avec une météo autre qu'orage → ignoré (false), comme `setPersonal`.
- Commentaire très long ou non-texte → rogné à 500 caractères / refusé, pas d'erreur 500.
- Journée changée alors que le lien est ouvert → 404 pour les participants et tunnel coupé par `sweep()`.
- Photo du jour prise sans lien ouvert, ou avec une rétro ouverte → aucun effet sur la rétro.

---

### Task 1 : `LiveControl` gère une séance daily

**Files:**
- Modify: `server/live-control.js`, `server/live.js` (`closeAllLive`)
- Test: `server/test/live-control.test.js`, `server/test/live.test.js`

**Interfaces:**
- Produces (`LiveControl`) :
  - `resolve() -> { kind: 'retro'|'daily', s, team, code } | null` ; pour `daily`, `s` est `team.daily` (il porte `live`). Renvoie `null` si `team.daily.live.open` est faux **ou** si `team.daily.date !== L.dateStr(new Date())`.
  - `openDaily(clientId, team, { tunnel = true } = {}) -> info` (appelle `V.openLive(team.daily)`).
  - `isDailyOpen(teamId) -> boolean`.
  - `closeIfDaily(teamId) -> Promise<void>` (ferme seulement si la séance ouverte est le daily de cette équipe).
  - `sweep() -> Promise<void>` : si `this.ref` existe mais que `resolve()` renvoie `null`, appelle `shutdown()`. `open`/`openDaily` démarrent `this.timer = setInterval(() => this.sweep(), 60000)` avec `.unref()` ; `shutdown()` l'efface.
  - `info()` inchangé dans sa forme ; ajoute `kind`.
- Produces (`live.js`) : `closeAllLive(store)` ferme aussi `t.daily.live` ouverts et les compte.
- Conflit : ouvrir un type quand l'autre est ouvert lève `LiveError(409, …)` avec « La météo du matin est déjà ouverte aux participants : fermez-la d’abord. » (rétro demandée) ou « Une séance de rétrospective est déjà ouverte aux participants : fermez-la d’abord. » (daily demandé). Le message existant pour deux rétros différentes reste.

- [ ] **Step 1 : tests en échec** (`live-control.test.js`, même gabarit que le test existant avec faux `tunnel`/`makeServer`) : `openDaily` renvoie une `publicUrl` ; `resolve().kind === 'daily'` ; ouvrir une rétro ensuite lève 409 avec le message météo, et inversement ; `sweep()` après `team.daily.date = '2000-01-01'` ferme tout (`ctl.info().open === false`, tunnel `stop()` appelé) ; `closeIfDaily('autre')` ne ferme rien. Dans `live.test.js` : `closeAllLive` ferme un `t.daily.live` ouvert et renvoie 1.
- [ ] **Step 2 :** `node --test server/test/live-control.test.js server/test/live.test.js` → FAIL.
- [ ] **Step 3 :** extraire de `open` un `_start(ref, s, team, tunnel)` partagé ; `ref` devient `{ kind, clientId, teamId, sessionId? }` ; `isOpen(sessionId)` ne vaut `true` que pour `kind === 'retro'`. Ne pas toucher à la signature de `open`.
- [ ] **Step 4 :** relancer → PASS ; lancer aussi `node --test server/test` (rien de cassé).
- [ ] **Step 5 :** commit `Météo du matin : séance daily dans LiveControl`.

### Task 2 : vue et saisie participant daily

**Files:**
- Modify: `server/live-actions.js`
- Test: `server/test/live-actions.test.js`

**Interfaces:**
- Consumes : `V.ensureLive`, `V.isParticipant`, `L.validWeather`, `L.nowISO` (`server/logic.js`).
- Produces :
  - `dailyView(d, team, pid) -> { kind: 'daily', open: boolean, date: string, me: { name }, mine: { weather, comment, needHelp, absent } | null }` ; `mine` vient de `d.personal[memberId]` ou `d.absent[memberId]` (`absent: true`, sans météo). Aucun autre champ de `d`.
  - `participantDaily(d, team, pid, body) -> { ok: true }` ; `body = { weather?, comment?, needHelp?, absent? }`. Membre retrouvé par nom dans `team.members` (actif) ; sinon `LiveError(404)`. `absent: true` → `d.absent[id] = true` et supprime `d.personal[id]`. Sinon exige `L.validWeather(weather)` (sinon `LiveError(400, 'Météo inconnue.')`), écrit `d.personal[id] = { weather, comment: trim(...).slice(0, 500), needHelp: !!needHelp && weather === 'orage', bySM: false, source: 'participant', at: L.nowISO() }` et supprime `d.absent[id]`. `comment` non-texte → traité comme vide. Jeton inconnu → `LiveError(401, …)` (via `who`).

- [ ] **Step 1 : tests en échec** : (a) `dailyView` pour Sam ne contient aucune clé ni valeur de la saisie de Jérémy (comparer `JSON.stringify` à une liste blanche de clés et vérifier que « Jérémy » et son commentaire sont absents) ; (b) saisie soleil → `d.personal[id].source === 'participant'` ; (c) `needHelp: true` avec `nuage` → `false` ; (d) `weather: 'tempête'` → 400 ; (e) commentaire de 2000 caractères → 500 ; (f) `absent: true` retire la météo existante ; (g) jeton faux → 401 ; (h) une saisie du SM (`bySM: true`) est écrasée par le participant, `bySM` redevient `false`.
- [ ] **Step 2 :** `node --test server/test/live-actions.test.js` → FAIL.
- [ ] **Step 3 :** implémenter les deux fonctions et les exporter.
- [ ] **Step 4 :** PASS. **Step 5 :** commit `Météo du matin : vue et saisie participant`.

### Task 3 : `ParticipantServer` sert les deux types

**Files:**
- Modify: `server/participants.js`
- Test: `server/test/participants-server.test.js`

**Interfaces:**
- Consumes : `resolve() -> { kind, s, team, code }` (Task 1), `A.dailyView`, `A.participantDaily` (Task 2).
- Produces : `GET api/meta` ajoute `kind` ; pour `daily`, `session.name` vaut « Météo du matin » et `members` reste la liste des prénoms actifs. `GET api/state` renvoie `A.dailyView(...)` si `kind === 'daily'`. Nouvelle route `POST api/daily` (liste blanche), acceptée **seulement** si `kind === 'daily'`. Sur `kind === 'daily'`, les routes `checkin|roti|notes|notes/:id|vote` répondent le même 404 que « hors liste » ; sur `retro`, `POST api/daily` aussi. Limites de débit, taille de corps et en-têtes inchangés.

- [ ] **Step 1 : tests en échec** (gabarit `boot`, avec une variante qui résout `{ kind: 'daily', s: team.daily, team, code }` et `team.daily = { date, personal: {}, absent: {}, keyPoints: 'SECRET' }`) : `meta` annonce `kind: 'daily'` ; `join` puis `POST api/daily` écrit `team.daily.personal` ; `state` de Sam ne contient ni `SECRET` ni la météo de Jérémy (comparer `text`) ; `notes`, `vote`, `roti`, `checkin` → 404 identique à `wrong` ; `POST api/daily` sur la rétro → 404 ; fermer (`open = false`) → 404.
- [ ] **Step 2 :** `node --test server/test/participants-server.test.js` → FAIL.
- [ ] **Step 3 :** ajouter `kind` au dispatch ; garder la liste `ROUTES` unique et filtrer par type avant tout traitement du corps.
- [ ] **Step 4 :** PASS. **Step 5 :** commit `Météo du matin : routes participant daily`.

### Task 4 : API du Scrum Master et fermeture à la photo

**Files:**
- Modify: `server/api.js` (routes près de `/api/photo` ~l.182 ; méthodes près de `liveView` ~l.1277 ; `takePhoto` ~l.1415), `server/main.js` (rien si `closeAllLive` suffit ; vérifier)
- Test: `server/test/live-api.test.js`

**Interfaces:**
- Produces :
  - `GET /api/daily/live -> dailyLiveView(t)` = `{ open, participants: [{ name, online }], answered: number, total: number, rev: string, localUrl, lanUrls, publicUrl, tunnelError }`. `answered` = membres actifs avec une saisie `source: 'participant'` ou absents déclarés ; `total` = membres actifs ; `rev` = chaîne qui change à chaque saisie (par ex. plus grand `at` de `t.daily.personal` + taille de `absent`).
  - `POST /api/daily/live/open -> dailyLiveView` (corps `{ tunnel?: boolean }`) ; `POST /api/daily/live/close -> dailyLiveView`.
  - `takePhoto` : après `this.save()`, `await this.live.closeIfDaily(t.id)` (ne touche pas une rétro ouverte).

- [ ] **Step 1 : tests en échec** (gabarit `prepare` de `live-api.test.js`, `HALO_TUNNEL=off` comme les tests existants) : ouvrir → `open: true`, `localUrl` contient `/p/` ; un participant poste sa météo via `pcall(url, 'POST', 'daily', …)` → `GET /daily/live` donne `answered: 1` et `rev` modifié, et `GET /state` montre `personal[...].source === 'participant'` ; ouvrir pendant qu'une rétro est ouverte → 409 ; **`POST /photo` ferme le lien** (`localUrl` ensuite → 404 côté participant, `GET /daily/live` → `open: false`) ; photo sans lien ouvert → réponse normale ; photo avec rétro ouverte → rétro toujours ouverte.
- [ ] **Step 2 :** `node --test server/test/live-api.test.js` → FAIL.
- [ ] **Step 3 :** implémenter ; `dailyLiveView` n'expose jamais le code autrement que dans les URLs.
- [ ] **Step 4 :** PASS + `node --test server/test`. **Step 5 :** commit `Météo du matin : API du Scrum Master et fermeture à la photo`.

### Task 5 : bouton et suivi côté Scrum Master

**Files:**
- Modify: `web/app.js` (`renderTeam` ~l.1315, libellé « saisie participant » à côté de `bySM`/`excel`), `web/style.css` (barre d'état)
- Create: `web/meteo-live.js` (fenêtre du lien, relecture), référencé dans `web/index.html`
- Test: `e2e/parcours-ui.js` (parcours existant : étendre), contrôle manuel documenté

**Interfaces:**
- Consumes : `GET/POST /api/daily/live…` (Task 4), `api`, `modal`, `toast`, `run`, `esc`, `$`, `confirmBox` d'`app.js`.
- Produces : `mlOpenModal()` ; `mlStart()` / `mlStop()` ; relecture toutes les 2 s tant que la vue `team` est affichée **et** `info.open` : si `rev` change, `S.state = await api('GET','/state')` puis rendu de la vue sans perdre le défilement (`renderKeepScroll`) ; arrêt de la relecture en quittant la vue, **sans fermer le lien**.

- [ ] **Step 1 :** dans `renderTeam`, ajouter à la barre du « Tour de table » le bouton `Ouvrir aux participants` (classe `btn`, `id="mlOpen"`) ; ouvert, il devient une pastille « Ouvert · 3/5 ont répondu » qui rouvre la fenêtre (lien à copier, adresses réseau, erreur de tunnel, liste des connectés, `Fermer aux participants`), en reprenant les composants de `rlModal`/`rlLinkRow` de `web/retro-live.js` (ne pas les dupliquer : les exposer si besoin). Message affiché une fois quand `Photo du jour` ferme le lien : « Le lien a été fermé avec la photo du jour. ».
- [ ] **Step 2 :** « saisie participant » dans le libellé du membre (`p.source === 'participant'`).
- [ ] **Step 3 :** étendre `e2e/parcours-ui.js` : le bouton existe sur Météo équipe et **n'existe sur aucun autre sous-onglet**. Lancer le parcours (voir `README.md`/`package.json` pour la commande) → PASS.
- [ ] **Step 4 :** vérification manuelle avec le skill `run` : ouvrir, rejoindre depuis `localUrl`, saisir, voir la saisie apparaître sans recharger, fermer. **Step 5 :** commit `Météo du matin : bouton et suivi côté Scrum Master`.

### Task 6 : page participant « Ma météo du matin »

**Files:**
- Modify: `web/participant/participant.js`, `web/participant/index.html` (titre neutre « Halo »), `web/participant/participant.css`

**Interfaces:**
- Consumes : `GET api/meta` (`kind`), `GET api/state` (`dailyView`), `POST api/daily`.
- Produces : quand `meta.kind === 'daily'` ou `state.kind === 'daily'` : accueil « Bienvenue ! Indiquez qui vous êtes pour donner votre météo du matin. » ; écran avec les 4 boutons météo (`WX`), champ commentaire (500 caractères), case « J'ai besoin d'aide » visible seulement si orage, bouton « Absent(e) aujourd'hui », confirmation « Merci, c'est enregistré. Vous pouvez encore modifier jusqu'au daily. ». Aucun affichage d'autres membres. Si `open` devient faux ou 404 : message « Cette séance est terminée. » (le texte « rétrospective » de `welcome` devient dépendant du `kind`).

- [ ] **Step 1 :** implémenter l'écran en réutilisant `WX`, `call`, `act`, le sondage de `start()` ; styles via les variables CSS existantes ; lisible sur téléphone.
- [ ] **Step 2 :** vérification manuelle (skill `run`, Playwright autorisé) : arrivée, saisie, modification, orage → case d'aide, absent, rechargement (identité conservée), lien fermé → message de fin. Aucun test automatisé ici : la confidentialité est déjà testée aux Tasks 2 et 3.
- [ ] **Step 3 :** commit `Météo du matin : page participant`.

### Task 7 : documentation et version

**Files:**
- Modify: `README.md` (section « Utilisation au daily » : étape 2), `docs/LISEZMOI.txt`, `docs/specs/meteo-equipe-ears.md` (INS-06 : l'exception d'écoute réseau couvre aussi la météo du matin ouverte), `package.json` (`2.7.0`), `web/app.js` « À propos » si la version y est codée en dur (vérifier)

- [ ] **Step 1 :** rédiger : bouton, lien, ce que voient les participants (uniquement leur saisie), fermeture automatique à la photo / au changement de journée, tunnel unique avec la rétro, import Excel conservé.
- [ ] **Step 2 :** `node --test server/test` complet → PASS ; relancer le parcours e2e.
- [ ] **Step 3 :** commit `Météo du matin : documentation et version 2.7.0`.

---

## Self-review

- **Couverture de la spec :** bouton uniquement sur Météo équipe (T5), saisie seule, aucune visibilité croisée (T2, T3), état `t.daily.live` et expiration (T1), tunnel unique (T1, T4), fermeture photo (T4), page participant (T6), INS-06 et version (T7), import Excel conservé (non touché, T7).
- **Cohérence des types :** `resolve()` renvoie `{ kind, s, team, code }` partout (T1, T3) ; `dailyView`/`participantDaily` (T2) consommés en T3 ; `dailyLiveView` (T4) consommé en T5.
- **Proportion :** le plan décrit des interfaces et des assertions, pas le corps des fonctions.
