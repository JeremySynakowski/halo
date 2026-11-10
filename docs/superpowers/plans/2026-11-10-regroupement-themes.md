# Regroupement des post-its par thèmes : plan de mise en œuvre

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Permettre de ranger les post-its d'une collecte sous des thèmes nommés (étape facultative « Regrouper »), avec aide à la nomination sans IA, puis de voter et de décider des actions en lisant les résultats par thème.

**Architecture:** La logique (catalogue de thèmes courants par équipe, suggestion de nom, thèmes d'une séance, validation du lien étape → collecte) vit dans deux modules serveur purs et testés (`server/retro-themes.js`, `server/retro-groupes.js`), branchés sur `server/retro.js` et `server/api.js`. Le navigateur (`web/retro.js`, `web/style.css`) affiche : nouvelle étape `group` à deux modes (Ranger / Voter), bouton « Regrouper » sur l'écran de collecte, gestion des thèmes de l'équipe.

**Tech Stack:** Node.js >= 22.15 sans dépendance (tests : `node --test`, `npm test`), JavaScript navigateur sans framework, textes en français ; parcours navigateur dans `e2e/parcours-ui.js`.

**Spec:** `docs/superpowers/specs/2026-11-10-regroupement-themes-design.md`. Contexte : `docs/specs/2026-11-10-animation-retro-design.md`.

## Global Constraints

- Application locale Node >= 22.15, aucune dépendance externe, aucun appel réseau ni IA : la suggestion de nom se fait par analyse de mots, en local.
- Interface en JavaScript sans framework ; tout texte visible en français ; styles via les variables CSS existantes (thèmes clair/sombre), grandes polices lisibles en partage d'écran.
- Le Scrum Master saisit seul les post-its (pas de saisie par participant).
- Les séances et déroulés existants restent jouables sans modification : une séance sans `themes`, un post-it sans `theme` se comportent comme avant.
- Le vote reste **par post-it** (mêmes + et −, même `votes` par personne) ; seul l'affichage est rangé par thème, avec le total des votes de chaque thème.
- Étape facultative : jamais ajoutée aux formats intégrés ni au fil conducteur par défaut (`buildFlow` inchangé).
- Hors périmètre : étapes `board` (décor illustré) ; vote sur les thèmes ; multi-postes ; révélation, minuteur/carillon, mur de remerciements.
- Limites : 30 étapes max par déroulé (`MAX_STEPS`) ; nom de thème 60 caractères ; données par séance (`s.themes`) et par équipe (`t.retroThemes`), aucun nouveau fichier de données.

## Review Focus

1. **Séance ancienne** (sans `themes`, notes sans `theme`) : se charge, se joue, se modifie sans erreur ; aucun écran de collecte existant ne change.
2. **Collecte vide ou à un seul post-it** : étape « Regrouper » jouable (zone « À ranger » vide, message clair) ; suggestion absente (pas d'erreur) pour un thème sans post-it ou sans mot exploitable.
3. **Suppression** d'un thème contenant des post-its (ils reviennent dans « À ranger »), d'un post-it rangé, de l'étape Regrouper (thèmes et rattachements supprimés, retour aux colonnes), de la collecte liée (refusé ou étape Regrouper invalide refusée).
4. **Copie d'un déroulé** (création de séance, duplication de modèle) : le lien `source` est recalculé ; déroulé enregistré avec Regrouper avant sa collecte, ou en double pour une collecte : refusé ; 30 étapes atteintes : le bouton « Regrouper » en séance affiche une erreur claire au lieu de planter.
5. **Votes déjà donnés avant le regroupement** : conservés, visibles par thème ; noms de thème en double (casse/accents différents) refusés ; thème vide jamais affiché dans « Voter » ni dans les résultats.

---

## File Structure

- Create `server/retro-themes.js` : catalogue de thèmes courants (intégrés, personnalisés et masqués par équipe) et suggestion de nom.
- Create `server/retro-groupes.js` : thèmes d'une séance (ajout, renommage, suppression, élagage des vides) et nettoyage après modification des étapes.
- Modify `server/retro.js` : type d'étape `group` (validation du lien, copie), champ `theme` des post-its, `themes` de la séance, nettoyage dans `updateSession`, exports.
- Modify `server/api.js` : routes du catalogue (`/api/retro/themes`) et des thèmes de séance.
- Modify `web/retro.js` : étape `group` (modes Ranger / Voter), bouton « Regrouper » en séance, collecte sans vote quand une étape Regrouper la suit, éditeur de déroulé, gestion des thèmes de l'équipe, mention du thème dans actions et résumé.
- Modify `web/style.css` : styles `.rs-grp-*`.
- Tests : `server/test/retro-themes.test.js`, `server/test/retro-groupes.test.js` (nouveaux), `server/test/retro.test.js` (étendu), `e2e/parcours-ui.js` (étendu).
- Modify `README.md`, `docs/LISEZMOI.txt` : section animation.

---

### Task 1: Catalogue de thèmes courants et suggestion de nom

**Files:**
- Create: `server/retro-themes.js`
- Test: `server/test/retro-themes.test.js`

**Interfaces:**
- Produces (CommonJS) :
  - `BUILTIN: { id: string, name: string, keywords: string[] }[]` — au moins 20 thèmes (communication, outils, rythme, qualité, organisation, processus, collaboration, dette technique, tests, déploiement, réunions, priorités, charge de travail, ambiance, formation, documentation, support, clients, planification, estimations, etc.), chacun avec au moins 5 mots-clés français sans accents (racines : `reunion`, `mail`, `teams`…).
  - `themeId(name: string): string` — `'t' + 8 premiers caractères hexadécimaux du sha1 du nom normalisé (trim, minuscules, sans accents)`.
  - `allThemes(team: { retroThemes?: { custom: {id,name}[], hidden: string[] } }): { id, name, keywords: string[], custom: boolean, hidden: boolean }[]` — intégrés puis personnalisés (mots-clés vides).
  - `addCustom(team, body: { name }): { id, name }` — crée `team.retroThemes` si absent ; `InvalidInput` (de `./suivi`) si nom vide, > 60 caractères ou déjà présent (intégré ou personnalisé, insensible à la casse et aux accents).
  - `setHidden(team, id, hidden: boolean): void` — `InvalidInput` si id inconnu.
  - `removeCustom(team, id): boolean` — `false` si l'id n'est pas personnalisé (un intégré se masque).
  - `suggestName(texts: string[], themes: { id, name, keywords }[]): { name: string, themeId: string, from: 'liste' | 'mots' } | null` — `themes` = thèmes visibles. Normalise (minuscules, sans accents), découpe en mots, écarte mots vides français et mots de moins de 4 lettres. Score d'un thème = nombre de mots du texte qui correspondent à un de ses mots-clés ou à un mot de son nom (égalité ou préfixe commun d'au moins 5 lettres) ; meilleur score >= 1 → `{ name, themeId, from: 'liste' }` (égalité : ordre du catalogue). Sinon le mot le plus fréquent (égalité : premier rencontré), mis en majuscule initiale, `themeId: ''`, `from: 'mots'`. `null` si aucun mot exploitable.

- [ ] **Step 1: Écrire les tests** (`retro-themes.test.js`)
  - `catalogue : au moins 20 thèmes, noms uniques, ids = themeId(name), au moins 5 mots-clés chacun`.
  - `ajout : nom vide, trop long (61), doublon du catalogue (« COMMUNICATION », « Qualite » pour « Qualité ») et doublon personnalisé refusés ; un nom valide apparaît dans allThemes avec custom: true`.
  - `masquer : setHidden passe hidden à true, id inconnu refusé ; removeCustom renvoie false pour un intégré, true pour un personnalisé`.
  - `suggestName : textes sur les réunions et Teams → { name: 'Communication' ou le thème dont les mots-clés correspondent, from: 'liste' } (assertion sur from et themeId d'un thème précis du catalogue de test) ; textes sans rapport avec le catalogue (« chaudière », « chaudière en panne ») → { name: 'Chaudière', from: 'mots', themeId: '' } ; tableau vide ou seulement des mots vides → null ; accents et casse ignorés ; un thème masqué (absent de la liste passée) n'est jamais proposé`.
- [ ] **Step 2: Lancer** `node --test server/test/retro-themes.test.js` → échec (module absent).
- [ ] **Step 3: Implémenter** `server/retro-themes.js`. Suivre `server/retro-questions.js` pour le schéma (`team.retroThemes`) et l'en-tête de commentaire.
- [ ] **Step 4: Lancer** le même test → PASS.
- [ ] **Step 5: Commit**
  ```bash
  git checkout -b retro-regroupement-themes
  git add server/retro-themes.js server/test/retro-themes.test.js docs/superpowers
  git commit -m "Rétro : catalogue de thèmes courants et suggestion de nom sans IA"
  ```

### Task 2: Étape `group`, thèmes de séance et rattachement des post-its

**Files:**
- Create: `server/retro-groupes.js`
- Modify: `server/retro.js` (`KINDS`, `cleanSteps`, `copySteps`, `createSession`, `updateSession`, `updateNote`, en-tête, exports)
- Test: `server/test/retro-groupes.test.js`, `server/test/retro.test.js`

**Interfaces:**
- Consumes: `L.newID` (`./logic`), `InvalidInput` (`./suivi`).
- Produces :
  - Étape `{ kind: 'group', source: string, title, minutes, text, icon }` : `source` = id d'une étape `postits` (pas `board`) située **avant** elle dans la liste. `cleanSteps` refuse (`InvalidInput`) : source absente, inconnue, non `postits`, placée après, ou deuxième étape `group` pour la même source.
  - `copySteps(steps)` recalcule `source` avec les nouveaux identifiants.
  - Séance : `themes: { [collectStepId]: { id: string, name: string }[] }` (défaut `{}`, absence tolérée sur les séances anciennes) ; post-it : `theme: string` (id de thème, `''` si aucun, absence tolérée).
  - `retro-groupes.js` :
    - `MAX_THEMES = 30` (par collecte), `MAX_NAME = 60`.
    - `themesOf(s, collectStepId): { id, name }[]`.
    - `addTheme(s, body: { stepId, name }, now?): { id, name }` — `stepId` = `source` d'une étape `group` de la séance (sinon `InvalidInput`) ; nom 1–60 caractères, unique dans la collecte (casse et accents ignorés), 30 max.
    - `renameTheme(s, themeId, name, now?): { id, name } | null` (`null` si inconnu ; mêmes règles de nom).
    - `removeTheme(s, themeId, now?): boolean` — remet `theme: ''` sur ses post-its.
    - `pruneEmptyThemes(s, now?): number` — retire les thèmes sans post-it, renvoie le nombre retiré.
    - `cleanAfterStepsChange(s): void` — supprime les thèmes dont la collecte n'a plus d'étape `group`, et vide `theme` des post-its dont le thème n'existe plus.
  - `retro.js` : `updateNote(s, id, { theme })` — `''` retire le rattachement ; sinon l'id doit appartenir à `themesOf(s, n.stepId)` (`InvalidInput` « Thème inconnu. »). `updateSession` appelle `cleanAfterStepsChange` après avoir remplacé les étapes. Exporte `KINDS` avec `'group'`.

- [ ] **Step 1: Écrire les tests**
  - Dans `retro.test.js` : `étape group valide ; refusée sans source, avec source inconnue, vers une étape text, vers une étape board, placée avant sa collecte, en double pour la même collecte` ; `copySteps : le source de la copie pointe vers l'étape de collecte copiée (nouvel id)` ; `createSession : themes {} ; une séance ancienne sans themes se modifie (updateNote theme '')` ; `updateNote : theme valide enregistré, '' retire, id inconnu refusé, post-it d'une étape board refuse un thème` ; `updateSession : retirer l'étape group supprime ses thèmes et vide theme des post-its ; les votes sont conservés`.
  - `retro-groupes.test.js` : `addTheme : crée, refuse nom vide, 61 caractères, doublon (« Outils » / « outils »), 31e thème, stepId sans étape group` ; `renameTheme : renomme, doublon refusé, id inconnu → null` ; `removeTheme : ses post-its repassent à theme '' et gardent leurs votes ; id inconnu → false` ; `pruneEmptyThemes : ne retire que les thèmes sans post-it et renvoie le nombre`.
- [ ] **Step 2: Lancer** `node --test server/test/retro.test.js server/test/retro-groupes.test.js` → échecs attendus.
- [ ] **Step 3: Implémenter** : `retro-groupes.js` sans dépendance vers `retro.js` (qui l'importe) ; dans `cleanSteps`, valider `group` après avoir figé les identifiants (le lien se vérifie sur les ids finaux des étapes précédentes). Mettre à jour l'en-tête de `retro.js` (modèle de données).
- [ ] **Step 4: Lancer** `npm test` → tout passe.
- [ ] **Step 5: Commit** `git add server && git commit -m "Rétro : étape Regrouper, thèmes de séance et rattachement des post-its"`.

### Task 3: Routes API

**Files:**
- Modify: `server/api.js` (table de routes ~l.130-157 ; méthodes près de `retroQuestions`)
- Test: parcours serveur existant (suivre le modèle de `server/test/parcours.test.js` pour les routes déjà testées de bout en bout) ou, à défaut, tests directs de la méthode comme dans `retro.test.js`

**Interfaces:**
- Consumes: Tasks 1 et 2.
- Produces (toutes sous `/api/retro`, mêmes conventions de réponse/erreur que les questions du brise-glace) :
  - `GET /themes` → `{ themes: allThemes(t) }` ; `POST /themes { name }` → `{ id, name }` ; `PUT /themes/{id} { hidden }` → `{ ok: true }` ; `DELETE /themes/{id}` → `{ ok: true }` ou 404 « Thème personnalisé introuvable. »
  - `POST /sessions/{id}/themes { stepId, name }` → `{ id, name }` ; `PUT /sessions/{id}/themes/{tid} { name }` → `{ id, name }` ou 404 ; `DELETE /sessions/{id}/themes/{tid}` → `{ ok: true }` ou 404 ; `POST /sessions/{id}/themes/prune` → `{ removed: number }`.
  - `POST /sessions/{id}/themes/{tid}/suggest` → `{ name, themeId, from }` calculé sur le texte des post-its du thème et les thèmes **visibles** de l'équipe ; `{}` s'il n'y a aucune suggestion.
  - `PUT /sessions/{id}/notes/{nid} { theme }` passe par `updateNote` (Task 2) sans nouvelle route.

- [ ] **Step 1: Écrire les tests** : `catalogue : ajout, doublon refusé (400), masquage, suppression d'un intégré (404)` ; `thème de séance : création, renommage, suppression remet theme '' sur ses post-its` ; `suggest : thème avec post-its parlant de réunions → from 'liste' ; thème vide → {}` ; `prune : renvoie le nombre de thèmes vides retirés` ; `séance inconnue → 404`.
- [ ] **Step 2: Lancer** → échecs. **Step 3: Implémenter** les routes et méthodes (`this.save()` après chaque écriture). **Step 4: Lancer** `npm test` → PASS.
- [ ] **Step 5: Commit** `git commit -am "Rétro : routes des thèmes (catalogue de l'équipe et thèmes de séance)"`.

### Task 4: Ajouter l'étape et passer le vote à l'étape Regrouper (navigateur)

**Files:**
- Modify: `web/retro.js` (`RS_KINDS`, éditeur `retroEditor`, `rsPostitsHTML`, `rsBind`), `web/style.css`

**Interfaces:**
- Produces (navigateur) :
  - `rsGroupOf(steps, collectId): object | null` — étape `group` dont `source === collectId`.
  - `rsVoteHost(st): { host: object } | null` — pour une collecte `st`, l'étape `group` qui porte son vote, ou `null`.
  - Modèle d'étape neuf (dans la table des modèles d'étape, ~l.31) : `group: { kind: 'group', title: 'Regrouper par thèmes', minutes: 5, icon: '🧩', text: 'Faites glisser les post-its sous un thème, puis nommez-le.', source: '' }`.

- [ ] **Step 1: Éditeur de déroulé** : `group` figure dans la liste des types d'étape ajoutables (libellé « Regroupement par thèmes ») ; le corps de l'étape propose un sélecteur « Collecte à regrouper » listant les étapes `postits` **précédentes** du brouillon (par titre) ; l'éditeur attribue un identifiant (16 caractères hexadécimaux) à toute étape sans `id` quand une étape `group` la référence ; enregistrer avec une source vide ou invalide affiche l'erreur du serveur.
- [ ] **Step 2: Bouton en séance** : sur l'écran d'une collecte (`postits`) qui contient au moins un post-it et n'a pas encore d'étape `group` liée, afficher un bouton « Regrouper » dans la barre `rs-tools` ; mis en avant (`primary`) à partir de 10 post-its. Clic : `PUT /retro/sessions/{id}` avec les étapes + une étape `group` (modèle ci-dessus, `source` = collecte) insérée juste après la collecte ; en cas de succès, remplacer `RS.s.steps` par la réponse, aller à l'étape insérée (`RS.i`, minuteur remis à sa durée) ; erreur (30 étapes atteintes…) → `toast(err.message, true)`.
- [ ] **Step 3: Vote délégué** : quand `rsVoteHost(st)` n'est pas `null`, `rsPostitsHTML` n'affiche plus les boutons + / − ni « Clore le vote » ni « Trier par votes » (et `rsNoteHTML` n'affiche que le total des points), avec la mention « Le vote se fait à l'étape « {titre de l'étape} ». ». Sans étape `group`, rendu strictement identique à l'actuel.
- [ ] **Step 4: Vérifier à la main** (`./lancer.sh`, ou le parcours de la Task 8) : collecte à 12 post-its → bouton « Regrouper » en évidence ; clic → arrive sur l'étape ; retour sur la collecte → plus de boutons de vote. `npm test` passe.
- [ ] **Step 5: Commit** `git commit -am "Rétro : ajout de l'étape Regrouper (éditeur et bouton en séance)"`.

### Task 5: Écran « Ranger » (glisser-déposer, thèmes, nom suggéré)

**Files:**
- Modify: `web/retro.js` (`rsRender`, `rsBind`, nouvelles fonctions `rsGroupHTML`, `rsGroupBind`), `web/style.css`

**Interfaces:**
- Consumes: routes de la Task 3 ; `rsVoteHost` (Task 4).
- Produces : `rsGroupHTML(st): string` (mode courant `RS.gmode[st.id]`, `'ranger'` par défaut) ; état `RS.gmode = {}` initialisé dans `retroStage`.

- [ ] **Step 1: Rendu** : `rsRender` appelle `rsGroupHTML` pour `st.kind === 'group'` (corps centré comme les autres écrans de contenu). Mode « Ranger » : bascule Ranger / Voter en tête ; à gauche la zone « À ranger (n) » (post-its de la collecte sans `theme`, couleur de leur colonne d'origine, texte et auteur) ; à droite un cadre par thème (nom, nombre de post-its, boutons renommer / supprimer) et un emplacement « + Nouveau thème ». Collecte sans post-it : message « Aucun post-it à regrouper : retournez à la collecte. ».
- [ ] **Step 2: Glisser-déposer** : un post-it se glisse vers un thème, d'un thème à un autre, ou vers « À ranger » (`PUT notes/{nid} { theme }`, id du thème ou `''`) ; retour visuel sur la cible survolée ; mise à jour locale de `RS.s.notes` ; fonctionne à la souris (HTML5 drag-and-drop ou événements pointeur, au choix, en s'inspirant de `rsDragNote`). Accessibilité clavier : à défaut de glisser, un menu « Ranger dans… » sur chaque post-it (liste des thèmes + « À ranger »).
- [ ] **Step 3: Création et nom** : « + Nouveau thème » (ou dépôt d'un post-it sur l'emplacement) crée un thème (`POST sessions/{id}/themes`) en mode saisie du nom, avec : la liste des thèmes courants visibles (`GET /retro/themes`, chargée une fois par ouverture de l'animation) à choisir d'un clic ; la suggestion du serveur (`POST …/suggest`, appelée dès que le thème contient au moins un post-it, et à chaque ajout) affichée en premier et acceptée d'un clic ; le champ de saisie libre. Un thème créé sans nom choisi reçoit un nom provisoire « Nouveau thème n » (modifiable).
- [ ] **Step 4: Vérifier** : 3 post-its, 2 thèmes, déplacements dans tous les sens, suppression d'un thème (post-its à gauche), suggestion sur un thème « réunions / Teams » ; thème clair et sombre ; `npm test` passe.
- [ ] **Step 5: Commit** `git commit -am "Rétro : écran Ranger (glisser-déposer, thèmes, nom suggéré)"`.

### Task 6: Mode « Voter », tri, actions et résumé par thème

**Files:**
- Modify: `web/retro.js` (`rsGroupHTML`, `rsGroupBind`, `rsActionsHTML`, `rsSummaryData`, `rsSummaryText`, `rsSummaryHTML`), `web/style.css`

**Interfaces:**
- Consumes: `RS.gmode` (Task 5), `RS.closed` (fermeture du vote, ensemble existant, clé = id de l'étape `group`), `RS.sort`.

- [ ] **Step 1: Mode Voter** : les post-its de la collecte, **rangés par thème** (thèmes non vides uniquement, puis bloc « Sans thème » s'il reste des post-its), chaque en-tête de thème affichant son nom et le **total des votes** de ses post-its ; chaque post-it avec les mêmes boutons + / − (`PUT notes/{nid} { vote: 1|-1 }`), réactions et suppression que dans la collecte ; barre `rs-tools` identique à l'existante (« n votes par personne » lu sur l'étape de collecte, case « Trier par votes », bouton « Clore le vote » / « Rouvrir le vote » avec les confettis existants) ; `Trier par votes` trie les thèmes par total décroissant puis les post-its ; vote clos : tri par votes forcé et « Le plus voté » sur le meilleur post-it, comme aujourd'hui. Si la collecte n'a pas `vote`, le mode Voter n'est pas proposé.
- [ ] **Step 2: Mention du thème** : dans `rsActionsHTML` (liste d'idées), `rsSummaryData` (idées les plus votées) et `rsSummaryText` (copie), ajouter le nom du thème du post-it quand il en a un (une puce de plus ; sans thème, rendu inchangé). Garder léger.
- [ ] **Step 3: Élagage** : à la clôture de la séance (`retroStageClose`, branche `done`), appeler `POST sessions/{id}/themes/prune` avant la création du support, en ignorant l'erreur réseau.
- [ ] **Step 4: Vérifier** : votes donnés avant le regroupement visibles dans Voter ; total de thème = somme des post-its ; thème vide jamais affiché ; séance sans Regrouper inchangée ; `npm test` passe.
- [ ] **Step 5: Commit** `git commit -am "Rétro : vote et résultats rangés par thème"`.

### Task 7: Gestion des thèmes courants de l'équipe

**Files:**
- Modify: `web/retro.js` (nouvelle `retroThemesModal`, lien depuis le sélecteur de nom et depuis le corps d'une étape `group` dans l'éditeur)

**Interfaces:**
- Consumes: routes `/retro/themes` (Task 3) ; modèle : `retroQuestionsModal` (l.208).

- [ ] **Step 1: Fenêtre** « Thèmes courants » : liste des thèmes (intégrés avec case « masqué », personnalisés avec suppression), champ « Ajouter un thème » (erreur du serveur affichée sur doublon / vide), mêmes conventions visuelles et d'accessibilité que la fenêtre des questions du brise-glace.
- [ ] **Step 2: Branchement** : lien « Gérer les thèmes courants » dans le sélecteur de nom (Task 5, recharge la liste en fermant) et dans l'éditeur sous le sélecteur de collecte.
- [ ] **Step 3: Vérifier** : masquer « Outils » → absent du sélecteur et des suggestions ; ajouter « Onboarding » → proposé en choix ; doublon refusé. `npm test` passe.
- [ ] **Step 4: Commit** `git commit -am "Rétro : gestion des thèmes courants de l'équipe"`.

### Task 8: Parcours navigateur, documentation et contrôle final

**Files:**
- Modify: `e2e/parcours-ui.js`, `README.md`, `docs/LISEZMOI.txt`

- [ ] **Step 1: Parcours** : étendre `e2e/parcours-ui.js` (même helper `step`, même faux Jira) avec : séance sur un atelier à colonnes, 4 post-its saisis, clic « Regrouper », création d'un thème, glisser d'un post-it, nom accepté depuis la liste, bascule Voter, un vote, vérification du total affiché dans l'en-tête du thème ; la page ne doit produire aucune erreur JavaScript. Lancer `npm run e2e` (si aucun navigateur utilisable, le dire et ne pas déclarer ce test passé).
- [ ] **Step 2: Documentation** : section « Regrouper par thèmes » dans `README.md` et `docs/LISEZMOI.txt` (ajout de l'étape, glisser-déposer, noms suggérés, vote par thème, gestion des thèmes courants).
- [ ] **Step 3: Contrôle final** : `npm test` (tout passe), relecture de `git diff main --stat`, vérification manuelle des cinq points de « Review Focus » (séance ancienne, collecte vide, suppressions, copie de déroulé et 30 étapes, votes antérieurs).
- [ ] **Step 4: Commit** `git commit -am "Rétro : parcours navigateur et documentation du regroupement par thèmes"`.
