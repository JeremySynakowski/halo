# Rétro : participation depuis les postes de l'équipe — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Permettre aux membres de l'équipe de renseigner leur météo, leurs post-its, leurs votes et leur ROTI depuis leur propre poste, pendant que le Scrum Master (SM) pilote seul la séance.

**Architecture:** L'état « séance ouverte » vit dans la séance (`s.live`, dans `donnees.json`). Un second écouteur HTTP (port libre, liste blanche de routes, code aléatoire dans l'URL) sert les participants ; un tunnel gratuit (binaire `cloudflared`, lancé en sous-processus) le rend joignable depuis Internet. Les participants interrogent l'état toutes les 2 s ; le navigateur du SM pousse l'étape courante au serveur et relit les ajouts des participants.

**Tech Stack:** Node ≥ 22.15 sans dépendance npm, JavaScript vanilla côté navigateur, `node --test`, `cloudflared` externe (non fourni dans le dépôt).

**Spec:** `docs/superpowers/specs/2026-11-10-retro-multi-participants-design.md` (lire en entier : les décisions validées y sont marquées, les hypothèses en **[hypothèse]**).

## Global Constraints

- Node ≥ 22.15, aucune dépendance npm ; front en JavaScript vanilla, textes en français, styles via les variables CSS existantes.
- Aucun frais d'hébergement ; Halo tourne sur le poste du SM.
- Le serveur du SM reste sur `127.0.0.1` ; il n'est jamais derrière le tunnel. Les participants passent uniquement par le second écouteur et le code de séance.
- Routes participant = liste blanche distincte des routes SM (jamais `/api/state`, Jira, réglages, sauvegardes).
- Anonymat **d'affichage** : l'auteur d'un post-it et le votant de chaque voix sont stockés dans `donnees.json` mais jamais envoyés à un participant, et jamais affichés.
- Les post-its des autres restent cachés (non envoyés par le serveur) jusqu'à la révélation par le SM.
- 3 voix par personne par défaut (`step.votes`), limites existantes conservées : 300 caractères par post-it, 500 post-its par séance.
- Les séances existantes et le mode SM seul restent jouables sans modification.
- Données dans le fichier unique `donnees.json` ; pas de nouveau fichier de données. Les handlers étant synchrones, les écritures sont déjà sérialisées : ne pas ajouter de file.
- Tests : `node --test` (`npm test`), un fichier par module, serveur réel via `server/test/helpers/halo-process.js` pour les tests de bout en bout.

## Review Focus

- Un participant ne reçoit jamais le texte des post-its des autres avant la révélation (inspecter le corps brut de la réponse, pas seulement le champ attendu) — Task 2.
- Un participant ne dépasse jamais sa limite de voix, même avec des requêtes rapprochées, et ne peut pas retirer une voix qu'il n'a pas donnée — Task 2.
- Un code faux, expiré, ou une séance fermée donnent exactement la même réponse 404 ; aucune route SM n'est atteignable ; pas de sortie de `web/participant/` par `..` — Task 3.
- ROTI avant check-in, nom en casse différente, deux postes avec le même prénom, rechargement avec le jeton mémorisé — Tasks 1 et 2.
- Séance supprimée ou Halo redémarré pendant une séance ouverte ; le SM n'a pas de tunnel installé — Tasks 4 et 5.

---

### Task 1: État de séance ouverte et arrivée des participants

**Files:**
- Create: `server/live.js`
- Test: `server/test/live.test.js`

**Interfaces:**
- Produces (toutes pures, sans accès disque, `s` = séance, `now` = ISO par défaut `L.nowISO()`) :
  - `class LiveError extends Error { status: number; similar?: string[] }`
  - `ensureLive(s): Live` avec `Live = { open, code, stepId, revealed:{[stepId]:true}, voteOpen:{[stepId]:true}, participants:{[pid]:{name,lastSeen}}, owners:{[noteId]:pid}, votes:{[pid]:{[noteId]:number}} }` (tout valeur par défaut vide/faux)
  - `openLive(s): string` (nouveau code `crypto.randomBytes(16).toString('base64url')`, `open = true`) ; `closeLive(s): void` (`open=false`, `code=''`, `voteOpen={}` ; le reste est conservé)
  - `setLiveStep(s, stepId): void` (erreur 400 si l'étape n'existe pas) ; `setRevealed(s, stepId, revealed: boolean): void` et `setVoteOpen(s, stepId, open: boolean): void` (400 si l'étape n'est pas de kind `postits` ou `board`)
  - `joinParticipant(s, team, body: {name, token?, add?, force?}, now?): {token, name, added: boolean}`
  - `touch(s, pid, now?): void`, `isOnline(live, pid, now?): boolean` (vu depuis moins de 15 s)
  - `closeAllLive(store): void` (parcourt clients/équipes/séances, appelle `closeLive` sur celles qui sont ouvertes)

- [ ] **Step 1: Write the failing tests** in `server/test/live.test.js`: `openLive génère un code de 22 caractères différent à chaque ouverture`; `closeLive invalide le code mais garde étape, révélations, propriétaires et votes`; `joinParticipant accepte un membre actif de l'équipe sans tenir compte de la casse (« jeremy » → « Jérémy » si accents ignorés)` ; `joinParticipant avec un nom inconnu et sans add renvoie LiveError 400` ; `avec add: true et un nom proche d'un membre (distance ≤ 1 hors accents/casse) renvoie LiveError 409 avec similar: [nom]` ; `avec add: true, force: true crée le membre actif dans team.members` ; `un second token avec le même prénom pendant que le premier est en ligne renvoie 409` ; `le même token revient (rechargement) et récupère son identité` ; `setRevealed refuse une étape de texte` ; `closeAllLive ferme les séances ouvertes de toutes les équipes`.
- [ ] **Step 2: Run** `node --test server/test/live.test.js` — Expected: FAIL (module absent).
- [ ] **Step 3: Implement `server/live.js`** avec les signatures ci-dessus. Recherche des noms : comparer en minuscules sans accents (`normalize('NFD')`) ; « proche » = distance de Levenshtein ≤ 1 ou inclusion. Plafond de 50 participants (LiveError 400). Le prénom est coupé à 60 caractères comme `author`.
- [ ] **Step 4: Run** `node --test server/test/live.test.js` — Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add server/live.js server/test/live.test.js
git commit -m "Rétro multi-participants : état de séance ouverte et arrivée des participants"
```

---

### Task 2: Actions participant, confidentialité et votes

**Files:**
- Create: `server/live-actions.js`
- Test: `server/test/live-actions.test.js`

**Interfaces:**
- Consumes: Task 1 (`ensureLive`, `touch`, `LiveError`) ; `server/retro.js` (`setCheckin`, `setRoti`, `addNote`, `updateNote`, `removeNote`).
- Produces (`pid` = jeton participant déjà validé ; `team` fournit `members` pour le roster ROTI) :
  - `participantView(s, team, pid, now?): View` — `View = { open, session:{name}, me:{name}, steps:[{id,kind,title}], stepId, step:{id,kind,title,text,icon,columns,votes}|null, checkins:{[membre]:weather}, roti:{[membre]:score}, notes:[{id,col,text,theme,mine,votes?,myVotes}], themes:[{id,name}], revealed, voteOpen, votesLeft, total? }` — les notes envoyées sont uniquement : les siennes avant révélation, toutes (anonymes) après ; `votes` (total) n'est présent qu'une fois le vote fermé ; jamais `author`, `owner`, `votesBy` ni `live`.
  - `participantCheckin(s, team, pid, weather: string): void` ; `participantRoti(s, team, pid, score: number): void` — seulement si l'étape courante est du bon kind ; pour le ROTI, délègue à `RET.setRoti` (les règles de présence existantes s'appliquent).
  - `participantAddNote(s, pid, {text, col}): Note` ; `participantEditNote(s, pid, nid, {text}): Note` ; `participantRemoveNote(s, pid, nid): void` — étape courante de kind `postits`, collecte non révélée, note à soi (`live.owners[nid] === pid`). `author` reste `''`.
  - `participantVote(s, pid, noteId, delta: 1|-1): {votesLeft:number}` — exige collecte révélée **et** `voteOpen`, budget = `step.votes` de la collecte (défaut 3), ne retire qu'une voix déjà donnée ; met à jour `live.votes[pid][noteId]` et le total `note.votes` (les anciens votes sans votant restent dans `note.votes` comme total historique).

- [ ] **Step 1: Write the failing tests** dans `server/test/live-actions.test.js` : `avant révélation, le JSON de la vue d'un participant ne contient pas le texte du post-it d'un autre (assert sur JSON.stringify)` ; `après révélation, il voit tous les post-its sans champ author/owner` ; `ajout hors collecte ou après révélation refusé (LiveError 409)` ; `édition et suppression limitées à ses propres post-its` ; `quatre votes d'un même participant : le 4e est refusé, votesLeft = 0` ; `retirer une voix jamais donnée est refusé` ; `vote refusé tant que voteOpen est faux ou que la collecte n'est pas révélée` ; `un post-it avec 2 anciens votes sans votant garde total 3 après un vote participant` ; `les totaux n'apparaissent dans la vue qu'après fermeture du vote` ; `participantCheckin refusé si l'étape courante n'est pas un check-in` ; `participantRoti avant check-in renvoie un message clair (pas d'exception non gérée)` ; `la vue ne contient jamais le code ni la liste des autres participants`.
- [ ] **Step 2: Run** `node --test server/test/live-actions.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement `server/live-actions.js`**. Construire la vue champ par champ (liste blanche), jamais en copiant la séance. Convertir les erreurs de `retro.js` (400) telles quelles ; les violations de phase en `LiveError` 409 avec message français.
- [ ] **Step 4: Run** `node --test server/test/live-actions.test.js server/test/retro.test.js` — Expected: PASS (le second fichier prouve l'absence de régression).
- [ ] **Step 5: Commit**

```bash
git add server/live-actions.js server/test/live-actions.test.js
git commit -m "Rétro multi-participants : actions participant, confidentialité et vote à 3 voix"
```

---

### Task 3: Écouteur participant (liste blanche)

**Files:**
- Create: `server/participants.js`
- Test: `server/test/participants-server.test.js`

**Interfaces:**
- Consumes: Tasks 1 et 2.
- Produces: `class ParticipantServer { constructor({ resolve: () => ({ s, team, code } | null), save: () => void, webDir: string }); start(): Promise<number> /* port libre, écoute 0.0.0.0 */; stop(): Promise<void> }`. `resolve` renvoie la séance ouverte courante ou `null`.
- Routes (toutes sous `/p/{code}/`, le code est comparé en temps constant ; **toute** autre URL, code faux, séance fermée, ou méthode inconnue → même 404 `introuvable`) : `GET /` et `GET /static/{fichier}` (uniquement `index.html`, `participant.js`, `participant.css` de `webDir`) ; `GET /api/meta` (nom de séance + noms des membres actifs, pour la page de bienvenue) ; `POST /api/join` ; `GET /api/state` ; `POST /api/checkin` ; `POST /api/roti` ; `POST /api/notes` ; `PUT /api/notes/{nid}` ; `DELETE /api/notes/{nid}` ; `POST /api/vote`. Le jeton participant est dans l'en-tête `X-Participant` ; `LiveError` → son statut, avec `{error, similar?}`.
- Limite de débit : 30 requêtes par 10 s par jeton (ou par IP sans jeton), au-delà 429. Corps JSON limité à 16 Ko.

- [ ] **Step 1: Write the failing tests** (serveur réel sur port libre, faux `resolve`) : `code faux, code vide, séance fermée et chemin hors liste renvoient le même 404 au caractère près` ; `/p/{code}/static/../../server/main.js renvoie 404` ; `/api/state, /api/clients et /api/retro/sessions ne répondent pas (404) sur cet écouteur` ; `join puis state renvoie la vue du participant` ; `state sans X-Participant valide renvoie 401` ; `31 requêtes en moins de 10 s → la 31e est 429` ; `un corps de plus de 16 Ko est refusé (413)` ; `save est appelé après chaque écriture et pas après un GET`.
- [ ] **Step 2: Run** `node --test server/test/participants-server.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement `server/participants.js`** avec `node:http`, sans réutiliser `App.handle`. Servir les fichiers statiques depuis une table de noms autorisés (pas de résolution de chemin libre).
- [ ] **Step 4: Run** `node --test server/test/participants-server.test.js` — Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add server/participants.js server/test/participants-server.test.js
git commit -m "Rétro multi-participants : écouteur dédié aux participants, liste blanche et limite de débit"
```

---

### Task 4: Pilotage côté SM et câblage dans l'application

**Files:**
- Create: `server/tunnel.js`
- Modify: `server/api.js` (nouvelles routes SM près des routes `/api/retro/sessions/*`, l.132-168 ; handlers près de `updateRetroRoti`), `server/main.js` (fermeture des séances ouvertes au démarrage, arrêt de l'écouteur et du tunnel dans `quit`)
- Test: `server/test/tunnel.test.js`, `server/test/live-api.test.js`

**Interfaces:**
- Consumes: Tasks 1 à 3.
- Produces `server/tunnel.js` : `startTunnel({ port: number, bin?: string, timeoutMs?: number }): Promise<{ url: string, stop(): void }>` ; recherche du binaire : `bin`, puis `process.env.HALO_CLOUDFLARED`, puis `outils/cloudflared[.exe]` à la racine du projet, puis `cloudflared` dans le PATH ; lance `cloudflared tunnel --url http://127.0.0.1:{port}` et lit l'adresse `https://….trycloudflare.com` dans stdout/stderr ; rejette en français (« Tunnel indisponible : … ») si le binaire manque, s'arrête ou dépasse `timeoutMs` (20 s). `lanUrls(port, code): string[]` (adresses IPv4 non internes, forme `http://{ip}:{port}/p/{code}/`).
- Routes SM (authentification existante, séance de l'équipe active) : `POST /api/retro/sessions/{id}/live/open` (corps `{tunnel?: boolean}`, défaut `true`) → `{ code, lanUrls, publicUrl: string|null, tunnelError: string }` ; `POST …/live/close` ; `GET …/live` → `{ open, stepId, revealed, voteOpen, participants:[{name, online}], lanUrls, publicUrl }` ; `PUT …/live` `{stepId}` ; `POST …/live/reveal` `{stepId, revealed}` ; `POST …/live/vote` `{stepId, open}`. Une seule séance ouverte à la fois (409 sinon). Les erreurs de tunnel n'empêchent pas l'ouverture (repli sur l'adresse locale, `tunnelError` rempli).
- Au démarrage de Halo (`main.js`, après le chargement du store) : `closeAllLive(store)` puis `store.save()` si quelque chose a changé ; supprimer une séance ouverte la ferme d'abord.

- [ ] **Step 1: Write the failing tests.** `tunnel.test.js` avec un faux binaire (script Node écrit dans un dossier temporaire, qui affiche une adresse `https://abc-def.trycloudflare.com`) : `startTunnel renvoie l'adresse affichée par le binaire` ; `rejette avec « Tunnel indisponible » si le binaire est introuvable` ; `rejette après timeoutMs si aucune adresse n'est affichée et tue le sous-processus` ; `stop() termine le sous-processus`. `live-api.test.js` avec `startHalo()` et `{tunnel:false}` : `open renvoie un code et des lanUrls, puis un participant rejoint par le port de l'écouteur et poste un post-it caché` ; `le SM voit le post-it du participant via GET /retro/sessions/{id} avant révélation` ; `après reveal, un second participant le voit sans auteur` ; `close fait répondre 404 à l'ancien lien` ; `rouvrir donne un nouveau code et l'ancien reste invalide` ; `redémarrer Halo ferme la séance mais garde étape et révélations` ; `ouvrir une seconde séance renvoie 409` ; `supprimer la séance ouverte coupe le lien`.
- [ ] **Step 2: Run** `node --test server/test/tunnel.test.js server/test/live-api.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement `server/tunnel.js`, les handlers de `api.js` et le câblage de `main.js`.** L'`App` garde la référence en mémoire `{ clientId, teamId, sessionId }` de la séance ouverte et fournit `resolve` à `ParticipantServer` ; l'écouteur démarre à l'ouverture et s'arrête à la fermeture ou à `quit`.
- [ ] **Step 4: Run** `npm test` — Expected: PASS (toute la suite).
- [ ] **Step 5: Commit**

```bash
git add server/tunnel.js server/api.js server/main.js server/test/tunnel.test.js server/test/live-api.test.js
git commit -m "Rétro multi-participants : pilotage par le SM, tunnel gratuit et câblage serveur"
```

---

### Task 5: Page participant

**Files:**
- Create: `web/participant/index.html`, `web/participant/participant.js`, `web/participant/participant.css`
- Test: `e2e/parcours-ui.js` (nouveau parcours « participant », sur le modèle des parcours existants)

**Interfaces:**
- Consumes: routes de la Task 3 (chemins relatifs à `/p/{code}/`, donc `fetch('api/state')`).
- Produces: page autonome (n'utilise pas `app.js`) : accueil → prénom (liste des membres, bouton « Je ne suis pas dans la liste » avec avertissement sur les noms proches) → écran de séance qui suit l'étape de `state` (interrogation toutes les 2 s, pause quand l'onglet est caché). Jeton mémorisé dans `localStorage` (clé `halo.participant.{code}`, lecture/écriture dans `try/catch`). Écrans : check-in (4 météos), ROTI (1 à 5), collecte (champ + liste de **ses** post-its modifiables, mention « Cachés jusqu'à la révélation »), vote (post-its groupés par thème, compteur « Il vous reste N voix », totaux visibles après fermeture), attente en lecture seule pour tous les autres kinds, post-its révélés anonymes en lecture seule. Lisible sur téléphone (une colonne, boutons ≥ 44 px), thème clair/sombre via variables CSS existantes (`web/suite-tokens.css`).

- [ ] **Step 1: Write the failing e2e** : un SM ouvre la séance (API), deux contextes de navigateur rejoignent, l'un pose un post-it caché que l'autre ne voit pas, le SM révèle, les deux le voient sans nom, un participant épuise ses 3 voix et le 4e bouton est désactivé, le rechargement de la page garde l'identité.
- [ ] **Step 2: Run** `npm run e2e` — Expected: FAIL (page absente).
- [ ] **Step 3: Implement the three files.** Échapper tout texte affiché ; ne jamais construire de HTML depuis `state` sans échappement.
- [ ] **Step 4: Run** `npm run e2e` — Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add web/participant e2e/parcours-ui.js
git commit -m "Rétro multi-participants : page participant"
```

---

### Task 6: Côté SM dans l'animation, documentation

**Files:**
- Modify: `web/retro.js` (`retroStage` l.395, `rsGo` l.447, `rsRender` l.844 et écrans check-in/ROTI/collecte/vote), `web/style.css` si besoin, `README.md`, `docs/specs/meteo-equipe-ears.md` (INS-06), `docs/specs/2026-11-10-animation-retro-design.md` (non-objectif levé)
- Test: `e2e/parcours-ui.js` (parcours SM)

**Interfaces:**
- Consumes: routes SM de la Task 4.
- Produces dans l'animation plein écran : bouton « Ouvrir aux participants » (fenêtre avec le lien public et le lien réseau local à copier, message d'erreur du tunnel et marche à suivre si `cloudflared` manque : le placer dans `outils/`) ; pastille avec le nombre de participants en ligne et leurs prénoms ; l'étape courante est envoyée au serveur (`PUT …/live`) à l'ouverture et à chaque `rsGo` ; sur une collecte : bouton « Révéler » ; sur une collecte révélée : bouton « Ouvrir le vote aux participants » / « Clore » ; pendant que la séance est ouverte, relecture toutes les 2 s de `GET /retro/sessions/{id}` pour mettre à jour `RS.s.notes`, `RS.s.checkins` et `RS.s.roti` sans casser une saisie en cours (pas de rendu complet si un champ a le focus) ; sur un post-it révélé, action « Rattacher un prénom » (SM seul, `PUT …/notes/{nid}` avec `author`) ; « Fermer aux participants » ; fermeture automatique à la clôture de la séance. Un membre ajouté par erreur peut être retiré par la route existante `PUT /api/members/{id}` (`active: false`) : proposer ce geste dans la liste des participants. Le mode SM seul est inchangé quand la séance n'est pas ouverte.
- Documentation : INS-06 précise l'exception (second écouteur actif uniquement pendant une séance ouverte, protégé par un code) ; README décrit l'ouverture, le tunnel (où placer `cloudflared`, absence de frais), le niveau d'anonymat réel (d'affichage seulement, à ne pas présenter à l'équipe comme cryptographique) et le repli sur l'adresse réseau local.

- [ ] **Step 1: Write the failing e2e** : le SM ouvre la séance (tunnel désactivé par variable d'environnement de test `HALO_TUNNEL=off`), change d'étape et le participant la suit, un post-it de participant apparaît chez le SM sans recharger, « Révéler », « Ouvrir le vote », « Rattacher un prénom » modifie l'auteur, « Fermer » invalide le lien.
- [ ] **Step 2: Run** `npm run e2e` — Expected: FAIL.
- [ ] **Step 3: Implement** les changements de `web/retro.js` (les noms de fonctions existantes servent de points d'accroche ; en ajouter dans le même fichier avec le préfixe `rs`) et la documentation.
- [ ] **Step 4: Run** `npm test && npm run e2e` — Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add web/retro.js web/style.css README.md docs/specs
git commit -m "Rétro multi-participants : pilotage dans l'animation et documentation"
```

---

## Self-review (faite avec la spec)

- Lancer/fermer, code, tunnel, repli réseau local : Task 4 (+ Task 6 pour l'interface). Arrivée, noms proches, jeton, doublons de prénom : Tasks 1 et 3, page en Task 5. Étape suivie automatiquement : `PUT …/live` (Task 4) poussé par Task 6. Météo et ROTI en direct : Task 2 (`checkins`/`roti` dans la vue). Post-its cachés, révélation, anonymat, rattachement par le SM : Tasks 2, 4 et 6. Vote 3 voix anonyme, totaux à la clôture, total historique : Task 2. Regroupement réservé au SM, lecture seule côté participant : Task 5. Vues d'attente, séance ouverte en cours de route, redémarrage : Tasks 2, 4, 5. INS-06 : Task 6.
- Non couvert volontairement : file d'écritures (inutile, handlers synchrones), LAN comme mode principal (repli seulement).
- Cohérence : `LiveError`, `ensureLive`, `participantView` et les routes `/p/{code}/api/*` portent les mêmes noms dans toutes les tâches.
- Hypothèse de plan (mon choix) : `cloudflared` n'est pas embarqué dans le dépôt ; il est cherché dans `outils/` puis le PATH. À confirmer avant la Task 4 : disponibilité du « quick tunnel » sans compte au moment de l'implémentation.
