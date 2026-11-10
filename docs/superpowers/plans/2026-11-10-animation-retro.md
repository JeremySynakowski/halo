# Animation de la rétrospective « pro mais vivante » : plan de mise en œuvre

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Refondre la séance d'animation de la rétro (cadre sobre, collecte colorée, check-in, ice-breaker à gros pool de questions) et le choix d'atelier (catalogue de 22+ formats, suggestion automatique, historique d'usage).

**Architecture:** La logique métier (pool de questions, tirage sans répétition, catalogue de formats, fil conducteur, suggestion) vit dans de nouveaux modules serveur purs et testés (`server/retro-questions.js`, `server/retro-formats.js`), branchés sur `server/retro.js` et `server/api.js`. Le navigateur (`web/retro.js`, `web/style.css`) ne fait qu'afficher ; les étapes existantes restent valides, deux types sont ajoutés (étape `checkin`, tirage `icebreaker`).

**Tech Stack:** Node.js >= 22.15 sans dépendance (tests : `node --test`, `npm test`), JavaScript navigateur sans framework, textes en français.

**Spec:** `docs/specs/2026-11-10-animation-retro-design.md` (maquettes : `.superpowers/brainstorm/35519-1794303429/content/`, non versionnées). Portée de ce plan : les trois étapes de livraison « cadre/collecte/check-in », « ice-breaker + pool », « choix/suggestion/catalogue ». Hors plan : regroupement par thèmes, révélation, ROTI, remerciements, synthèse, carillon, multi-postes.

## Global Constraints

- Application locale Node >= 22.15, aucune dépendance externe ; interface en JavaScript sans framework ; tout texte visible en français.
- Le Scrum Master saisit seul les post-its (pas de saisie par participant) : pas de compteur « n sur N ont écrit », pas de flou par personne.
- Les séances et déroulés existants restent jouables **sans** le nouveau fil conducteur : tout ancien type d'étape, tout ancien thème (`sobre`, `ocean`, `espace`, `cinema`, `jungle`), tout tirage `question` avec liste de questions, et toute réaction déjà enregistrée sur un post-it restent valides.
- Données par équipe (comme actions, impediments, modèles) ; pas de nouvelle dépendance ni de nouveau fichier de données : tout se range dans `t.retroQuestions` et dans les séances (`t.retroSessions`).
- Limites existantes à respecter : 30 étapes max par déroulé, 6 colonnes par collecte, 200 caractères par question, 100 caractères par titre d'étape.
- Météo : clés `soleil`, `nuage`, `brouillard`, `orage` (table `W` de `web/app.js`, ordre `ORDER`).
- Pool de questions : au moins 120 questions réparties en 6 catégories ; catalogue : au moins 22 formats.
- Style : suivre les variables CSS existantes (thèmes clair/sombre), grandes polices lisibles en partage d'écran.

## Review Focus

1. **Données anciennes** : une séance/un déroulé enregistré avant (tirage `question` avec 8 questions, réactions 😂/❤️ sur des post-its, étapes sans nouveaux champs) se charge, se joue et se modifie sans erreur ; retirer une réaction ancienne fonctionne.
2. **Pool épuisé ou vide** : si toutes les questions des catégories choisies ont été posées récemment, le tirage repart du pool complet sans erreur ; si aucune question n'est disponible (tout masqué), message clair et pas de plantage.
3. **Équipe sans membre / sprint sans donnée** : check-in avec une équipe sans membre actif, nom de membre inconnu ; suggestion absente (et non erronée) pour un sprint sans photo ; catalogue affiché quand l'équipe n'a jamais fait de séance.
4. **Historique vs pool modifié** : une question posée puis masquée ou supprimée reste dans l'historique de la séance (le texte est conservé) ; ajouter deux fois le même texte est refusé.
5. **Débordements d'affichage** : déroulé de 12+ étapes ou titres longs dans la barre d'étapes (troncature, pas de saut de ligne) ; format du catalogue qui dépasserait 30 étapes une fois le fil conducteur ajouté.

---

## File Structure

- Create `server/retro-questions.js` : pool intégré, catégories, questions personnalisées/masquées par équipe, tirage sans répétition.
- Create `server/retro-formats.js` : catalogue de formats, fil conducteur, usage et suggestion.
- Modify `server/retro.js` : types `checkin` et tirage `icebreaker`, réactions, `recordAsked`, `setCheckin`, `builtinView` branché sur le catalogue ; retirer l'ancienne liste `QUESTIONS`/`BUILTIN`/`opening`/`closing` devenues inutiles.
- Modify `server/api.js` : routes (formats, suggestion, questions, tirage, check-in).
- Modify `web/retro.js` : lecteur (barre, collecte, check-in, ice-breaker), éditeur, sélecteur d'atelier, gestion des questions.
- Modify `web/app.js` : icônes SVG ajoutées à `ICONS`, signaux de suggestion.
- Modify `web/style.css` : styles `.rs-*` du nouveau rendu.
- Tests : `server/test/retro.test.js` (adapté), `server/test/retro-questions.test.js`, `server/test/retro-formats.test.js` (nouveaux).
- Modify `README.md`, `docs/LISEZMOI.txt` : section animation.

---

### Task 1: Pool de questions et tirage sans répétition

**Files:**
- Create: `server/retro-questions.js`
- Test: `server/test/retro-questions.test.js`

**Interfaces:**
- Produces (CommonJS exports) :
  - `CATEGORIES: { key: string, label: string }[]` — clés `culture`, `fun`, `humour`, `equipe`, `sprint`, `connaitre` ; libellés « Culture générale », « Fun », « Humour », « Équipe », « Sprint », « Pour se connaître ».
  - `POOL: { id: string, text: string, category: string }[]` — questions intégrées.
  - `questionId(text: string): string` — `'q' + 8 premiers caractères hexadécimaux du sha1 du texte normalisé (trim, minuscules)`.
  - `allQuestions(team: { retroQuestions?: { custom: {id,text,category}[], hidden: string[] } }): { id, text, category, custom: boolean, hidden: boolean }[]`.
  - `addCustom(team, body: { text, category }): { id, text, category }` — crée `team.retroQuestions` si absent ; erreur `InvalidInput` (de `./suivi`) si texte vide, > 200 caractères, catégorie inconnue, ou texte déjà présent (pool ou personnalisé, insensible à la casse).
  - `setHidden(team, id: string, hidden: boolean): void` — erreur `InvalidInput` si l'id est inconnu.
  - `removeCustom(team, id: string): boolean` — `false` si l'id n'est pas une question personnalisée (une question intégrée ne se supprime pas, elle se masque).
  - `recentAskedIds(sessions: { createdAt: string, asked?: { q: string }[] }[], limit = 5): Set<string>`.
  - `pickQuestion({ questions, categories, recent, rng = Math.random }): { question: {id,text,category}, exhausted: boolean } | null` — filtre les questions non masquées dont la catégorie est dans `categories` (liste vide = toutes) ; tire parmi celles absentes de `recent` ; si toutes sont dans `recent`, tire dans le filtre complet et renvoie `exhausted: true` ; `null` s'il n'y a aucune question disponible.

- [ ] **Step 1: Écrire les tests** (`retro-questions.test.js`)
  - `pool : au moins 120 questions, au moins 20 par catégorie (culture, fun, humour, equipe, sprint), textes uniques, 200 caractères max, identifiants uniques` (`assert.ok(POOL.length >= 120)`, etc., les ids égaux à `questionId(text)`).
  - `ajout : texte vide, trop long, catégorie inconnue et doublon (même avec casse différente, ou texte du pool) refusés ; une question valide apparaît dans allQuestions avec custom: true`.
  - `masquer : setHidden(team, id, true) fait passer hidden à true, id inconnu refusé ; removeCustom renvoie false pour une question intégrée et true pour une personnalisée`.
  - `tirage : jamais une question masquée, jamais hors catégories, évite recent ; recent couvrant tout le filtre → exhausted: true et une question quand même ; aucun candidat (tout masqué) → null` (rng déterministe `() => 0`).
  - `recentAskedIds : ne garde que les 5 séances les plus récentes, ignore une séance sans asked`.
  - `historique : une question masquée ou supprimée reste lisible dans une séance` (l'entrée `asked` porte `q` et `text`, aucune lecture du pool n'est nécessaire).
- [ ] **Step 2: Lancer** `node --test server/test/retro-questions.test.js` → doit échouer (module absent).
- [ ] **Step 3: Implémenter** `server/retro-questions.js` avec les signatures ci-dessus. Rédiger les 120+ questions en français (culture générale, fun, humour, équipe, sprint, « pour se connaître »), reprenant les 8 questions de l'ancien `QUESTIONS` de `server/retro.js` (réparties dans les catégories adaptées), sans doublon, ton adapté à une équipe pro (humour léger, rien de personnel intrusif).
- [ ] **Step 4: Lancer** le même test → PASS.
- [ ] **Step 5: Commit** (créer d'abord la branche : `git checkout -b retro-animation-pro` ; le spec et `.gitignore` déjà indexés partent dans ce premier commit)
  ```bash
  git add server/retro-questions.js server/test/retro-questions.test.js docs/specs .gitignore docs/superpowers/plans
  git commit -m "Rétro : pool de questions du brise-glace et tirage sans répétition"
  ```

### Task 2: Nouveaux types d'étape, réactions, historique et check-in (modèle)

**Files:**
- Modify: `server/retro.js` (`KINDS`, `DRAWS`, `REACTIONS`, `cleanSteps`, `copySteps`, `updateNote`, exports)
- Test: `server/test/retro.test.js`

**Interfaces:**
- Consumes: `CATEGORIES` de `./retro-questions`.
- Produces :
  - Étape `{ kind: 'checkin' }` : mêmes champs communs que `text` (titre, minutes, texte, icône), aucun champ propre.
  - Étape `{ kind: 'draw', draw: 'icebreaker', categories: string[], seconds: number }` : `categories` filtrées sur `CATEGORIES` (vide = toutes), `seconds` entier borné 10–120 (défaut 30), pas de liste `questions` requise. Le tirage `question` (avec liste) reste valide inchangé.
  - Séance : `checkins: { [stepId]: { [member: string]: 'soleil'|'nuage'|'brouillard'|'orage' } }` et `asked: { q: string, text: string, at: string }[]` (défaut `{}` / `[]` à la création).
  - `setCheckin(session, body: { stepId, member, weather }, now?): { [member]: weather }` — `weather === ''` retire la réponse ; erreurs `InvalidInput` : étape inconnue ou non `checkin`, membre vide (60 caractères max), météo inconnue.
  - `recordAsked(session, question: { id, text }, now?): void` — ajoute `{ q: id, text, at }`, conserve au plus 200 entrées (les plus récentes).
  - `REACTIONS = ['👍','🔥','👏','💡']` pour **ajouter** ; `unreact` accepte toute réaction déjà présente sur le post-it (anciens 😂/❤️ inclus).

- [ ] **Step 1: Écrire les tests** dans `retro.test.js` :
  - `étape checkin valide ; étape icebreaker : catégories inconnues écartées, seconds borné (5 → 10, 500 → 120, absent → 30), aucune liste de questions exigée`.
  - `tirage question avec liste (ancien format) reste valide` (8 questions, `draw: 'question'`).
  - `setCheckin : enregistre, remplace, retire avec weather vide ; étape inconnue, étape non checkin, membre vide, météo inconnue refusés ; la séance créée a checkins {} et asked []`.
  - `recordAsked : plafonné à 200, garde le texte`.
  - `réactions : react accepte 👍 🔥 👏 💡, refuse 😂 et ❤️ ; unreact retire une réaction ancienne ❤️ déjà présente`.
  - **Adapter** le test existant « formats prédéfinis : thème, couleurs… brise-glace » (ligne ~101) pour qu'il attende un tirage `icebreaker` à la place de `question` (voir Task 3 pour son contenu final).
- [ ] **Step 2: Lancer** `node --test server/test/retro.test.js` → échecs attendus sur les nouveaux tests.
- [ ] **Step 3: Implémenter** dans `server/retro.js` : valider les nouveaux champs dans `cleanSteps` (`copySteps` copie `categories`), initialiser `checkins`/`asked` dans `createSession` (et tolérer leur absence sur les séances anciennes : lecture `s.checkins || {}`), ajouter `setCheckin` et `recordAsked`, séparer la liste des réactions autorisées à l'ajout de la liste tolérée au retrait. Mettre à jour l'en-tête de commentaire du fichier (modèle de données).
- [ ] **Step 4: Lancer** les tests → PASS.
- [ ] **Step 5: Commit** `git commit -am "Rétro : étapes check-in et ice-breaker, historique des questions, réactions"`.

### Task 3: Catalogue de formats et fil conducteur

**Files:**
- Create: `server/retro-formats.js`
- Modify: `server/retro.js` (`builtinView`, `findTemplate`, suppression de `BUILTIN`, `opening`, `closing`, `QUESTIONS`, `drawStep`)
- Test: `server/test/retro-formats.test.js`, `server/test/retro.test.js`

**Interfaces:**
- Consumes: `L.newID` (`./logic`).
- Produces :
  - `FORMATS: { id, name, category: 'classique'|'creatif'|'donnees', description, tags: string[], theme, collect: { kind: 'postits'|'board', title, text, minutes, columns: {label,emoji,color}[], scene?: string, vote?: boolean }, lead?: string[] }[]` — `lead` = diapos de données (clés de `SLIDES`) à placer avant la collecte, pour la catégorie « donnees » ; tags parmi `ressentis`, `serein`, `donnees`, `probleme`, `creatif`.
  - `buildFlow(format): object[]` — étapes brutes (non validées) dans l'ordre : cadrage (`text`, « Bienvenue »), `checkin`, ice-breaker (`draw: 'icebreaker'`, toutes catégories, 4 min), diapo `lastActions`, diapo `stats`, les diapos de `lead`, l'étape de collecte du format, étape `actions`, `text` « Clôture ». Chaque étape porte un `text` (objectif/consigne pour l'animateur).
  - `formatView(format): object` — `{ id, name, description, builtin: true, theme, bgImage: '', category, tags, minutes, columns, steps }` avec `steps` validées par `cleanSteps` ; `minutes` = somme des durées du fil conducteur.
- `server/retro.js` : `builtinView()` renvoie `FORMATS.map(formatView)` ; les identifiants historiques `builtin-ssc`, `builtin-msg`, `builtin-4l`, `builtin-voilier`, `builtin-route`, `builtin-montagne`, `builtin-meteo` sont conservés pour leurs formats.

- [ ] **Step 1: Écrire les tests** (`retro-formats.test.js`) :
  - `catalogue : au moins 22 formats, identifiants et noms uniques, au moins 5 formats par catégorie, les 7 identifiants historiques présents`.
  - `chaque format : fil conducteur valide via cleanSteps, au plus 30 étapes, 6 colonnes max, couleurs de colonnes connues, contient checkin, icebreaker, lastActions, une collecte et actions dans cet ordre relatif`.
  - `formats « donnees » : leurs diapos lead précèdent la collecte`.
  - `formatView : minutes = somme des étapes, identifiants d'étapes en hexadécimal 16 caractères et régénérés à chaque appel`.
  - Dans `retro.test.js` : adapter « formats prédéfinis… » (thèmes : `ocean`, `espace`, `cinema`, `jungle`, `sobre` toujours présents ; SSC = colonnes `['green','red','blue']` ; ice-breaker de type `icebreaker`).
- [ ] **Step 2: Lancer** `node --test server/test/retro-formats.test.js server/test/retro.test.js` → échecs attendus.
- [ ] **Step 3: Implémenter** `server/retro-formats.js` : écrire les 22+ formats avec descriptions, colonnes colorées et consignes en français — les 7 existants (descriptions et colonnes reprises à l'identique) plus au moins : Starfish, Plus / Delta, Keep / Drop / Add / Improve, Rose / Bourgeon / Épine, Ce qui a marché / pas marché / à essayer, Lean Coffee, Ligne de temps du sprint, Montgolfière, Speedboat, Les trois petits cochons, Titre de journal, Le film du sprint, Cinq pourquoi, Forces / Faiblesses / Opportunités / Menaces, Les six chapeaux, Enquête appréciative, Gratitude, Health check de l'équipe, Rétro orientée données (variantes approximées par colonnes + consigne, sans nouveau type d'étape ; tags renseignés de façon à ce que chacun des cinq tags ait au moins 3 formats). Brancher `builtinView`/`findTemplate` dans `server/retro.js` et supprimer le code devenu inutile.
- [ ] **Step 4: Lancer** `npm test` → tout passe.
- [ ] **Step 5: Commit** `git commit -am "Rétro : catalogue de 22 formats et fil conducteur autour de l'atelier"` (avec les nouveaux fichiers).

### Task 4: Usage des formats et suggestion automatique

**Files:**
- Modify: `server/retro-formats.js`
- Test: `server/test/retro-formats.test.js`

**Interfaces:**
- Produces :
  - `formatUsage(sessions: { templateName, sprintId, sprintName, createdAt }[], formats = FORMATS): { [formatId]: { sprintId, sprintName, count, lastAt } }` — rapproche `templateName` du `name` du format ; absent si jamais utilisé.
  - `suggestFormat({ signals, formats = FORMATS, usage }): { formatId, tag, reason } | null` avec `signals: { hasData: boolean, stormDays: number, openImpediments: number, goalMissed: boolean | null }`. Règles, dans l'ordre : `!hasData` → `null` ; `stormDays >= 2` ou `openImpediments >= 2` → tag `ressentis`, raison « {n} jour(s) d'orage ou de brouillard et {m} impediment(s) ouvert(s) : un format centré sur les ressentis aide à les exprimer. » ; `goalMissed === true` → tag `donnees`, raison « L'objectif du sprint n'a pas été atteint : partez des données. » ; sinon tag `serein`, raison « Sprint plutôt serein : un format simple pour décider de peu d'actions. ». Parmi les formats portant le tag : d'abord jamais utilisés, sinon le moins récemment utilisé, à égalité l'ordre du catalogue.

- [ ] **Step 1: Écrire les tests** : `formatUsage compte et garde la séance la plus récente, ignore un nom inconnu, renvoie {} sans séance` ; `suggestFormat : sans données → null ; orage → format de tag ressentis ; impediments → ressentis ; objectif manqué → donnees ; sinon serein ; préfère un format jamais utilisé ; si tous utilisés, le plus ancien ; la raison cite les nombres` ; `signaux limites : stormDays 1 et impediments 1 → serein ; goalMissed null → serein`.
- [ ] **Step 2: Lancer** → échecs. **Step 3: Implémenter** les deux fonctions. **Step 4: Lancer** → PASS.
- [ ] **Step 5: Commit** `git commit -am "Rétro : usage des formats et suggestion d'atelier"`.

### Task 5: Routes API

**Files:**
- Modify: `server/api.js` (table des routes ~ligne 122, méthodes près de `retroTemplates` ~ligne 1002)

**Interfaces:**
- Consumes: Tasks 1 à 4. Chaque méthode suit le modèle des routes retro existantes (`this.ctx().t` pour l'équipe, `this.save()`/équivalent existant après écriture, `notFound`, `InvalidInput` → 400).
- Produces (JSON) :
  - `GET /api/retro/formats` → `{ formats: [{ id, name, category, description, tags, minutes, columns: [{label,emoji,color}], usage: {sprintId, sprintName, count} | null }] }`.
  - `POST /api/retro/suggest` corps `{ hasData, stormDays, openImpediments, goalMissed }` → `{ formatId, tag, reason }` ou `{}`.
  - `GET /api/retro/questions` → `{ categories, questions: [{ id, text, category, custom, hidden }] }` ; `POST /api/retro/questions` `{ text, category }` → question créée ; `PUT /api/retro/questions/{id}` `{ hidden }` ; `DELETE /api/retro/questions/{id}` (404 si intégrée).
  - `POST /api/retro/sessions/{id}/draw` corps `{ categories? }` → `{ question: {id,text,category}, exhausted }` et enregistre via `recordAsked` ; 404 « Aucune question disponible. » si `pickQuestion` renvoie `null`. L'historique « récent » inclut la séance courante.
  - `PUT /api/retro/sessions/{id}/checkin` corps `{ stepId, member, weather }` → `{ checkin: {...} }`.

- [ ] **Step 1: Ajouter les routes et méthodes.**
- [ ] **Step 2: Vérifier à la main sur des données jetables** (jamais les vraies données) :
  ```bash
  METEO_DATA_DIR=/tmp/halo-test METEO_NO_BROWSER=1 node server/main.js
  ```
  puis, avec `curl` sur le port affiché : `GET /api/retro/formats` (≥ 22 formats), `GET /api/retro/questions` (≥ 120), `POST /api/retro/suggest` avec `{"hasData":false}` → `{}`. Attendu : réponses JSON conformes ; arrêter le serveur ensuite.
- [ ] **Step 3: Lancer** `npm test` → PASS. **Step 4: Commit** `git commit -am "Rétro : routes formats, suggestion, questions, tirage et check-in"`.

### Task 6: Lecteur d'animation — cadre sobre et collecte colorée

**Files:**
- Modify: `web/retro.js` (`rsRender`, `rsNoteHTML`, `rsPostitsHTML`, `rsBoardHTML`, `rsGo`, `rsDoDraw`, action « Ajouter », `RS_REACTS`, `RS_THEMES`)
- Modify: `web/app.js` (`ICONS`)
- Modify: `web/style.css` (bloc `.rs-*`, lignes ~534 et suivantes)

**Interfaces:**
- Consumes: `REACTIONS` limité à 4 (Task 2) ; `ico(name)` existant.
- Produces : rendu uniquement (aucune nouvelle fonction exportée) ; `RS_REACTS = ['👍','🔥','👏','💡']` ; icônes SVG de ligne ajoutées à `ICONS` : `play`, `pause`, `reset`, `bell`, `bellOff`, `party`, `flag`, `dice`, `target`.

- [ ] **Step 1: Barre du haut** : remplacer les points `.rs-dots` par des segments nommés (`.rs-seg`, un par étape : titre tronqué avec `text-overflow: ellipsis` et durée en minutes ; étape active en dégradé accent, étapes passées teintées), garder le minuteur en anneau et ses boutons en icônes SVG (plus d'émojis ▶ ⏸ ↺ 🔔 🔕 🎉 🏁 🎲 🎯 dans le cadre). Navigation du bas : afficher le temps restant de la séance (somme des durées des étapes restantes) et le titre de l'étape suivante.
- [ ] **Step 2: Collecte colorée** : en-têtes de colonnes en dégradé plein selon `pc-<couleur>`, post-its teintés par colonne, inclinaison `--tilt` ramenée à au plus ±0,9° (coefficient 0,45 au lieu de 0,7), ombre douce, compteur de post-its par colonne conservé ; trophée 🏆 remplacé par un bandeau « Le plus voté » ; vote affiché en pastilles (une par vote, au plus 10 visibles puis « +n ») avec les boutons −/+ conservés ; palette de réactions limitée à `RS_REACTS`, les réactions anciennes déjà présentes restent affichées et retirables ; animation brève (≤ 400 ms, désactivée si `rsReduced()`) à l'arrivée d'une réaction.
- [ ] **Step 3: Confettis** : ne les déclencher que par le bouton manuel et à la clôture du vote ; retirer l'appel de `rsGo` (fin de rétro), de `rsDoDraw` (tirage) et de la création d'action. Retirer les émojis des libellés de `RS_THEMES` (le thème `sobre` reste le défaut).
- [ ] **Step 4: Vérifier** : `node --check web/retro.js web/app.js` sans erreur ; lancer `lancer.sh` (ou `METEO_DATA_DIR=/tmp/halo-test node server/main.js`), créer une séance « Start / Stop / Continue », animer et contrôler : barre d'étapes lisible avec 12 étapes (titres tronqués, pas de retour à la ligne), post-its colorés et peu inclinés, aucun confetti en changeant d'étape ou en tirant au sort, thèmes clair et sombre lisibles. Si aucun navigateur n'est disponible pour l'agent, demander à l'utilisateur de faire ce contrôle.
- [ ] **Step 5: Commit** `git commit -am "Rétro : cadre sobre et collecte plus colorée dans l'animation"`.

### Task 7: Lecteur d'animation — check-in et ice-breaker

**Files:**
- Modify: `web/retro.js` (`rsRender` aiguillage par type, nouvelles fonctions, `RS_KINDS`, `RS_NEW`)
- Modify: `web/style.css`

**Interfaces:**
- Consumes: routes `PUT /retro/sessions/{id}/checkin` et `POST /retro/sessions/{id}/draw` (Task 5) via `api2` comme les autres appels de la séance ; `active().members` (membres actifs).
- Produces :
  - `rsCheckinHTML(st): string` — quatre cartes météo (clés et icônes de `W`), plateau « Pas encore répondu » avec les membres actifs non pointés ; un clic sur un membre puis sur une carte l'y place, un clic sur sa pastille sur une carte la retire ; ligne « k sur N pointés » ; équipe sans membre : message « Aucun membre actif dans l'équipe. » sans erreur.
  - `rsIcebreakerHTML(st): string` — carte-question en dégradé, filtres de catégories (puces, toutes actives par défaut), « Question suivante » (appelle `/draw`, réponse 404 → message « Aucune question disponible : réactivez des questions ou changez de catégorie. »), « Personne suivante » (parcourt les membres actifs sans répétition, repart à zéro quand tous sont passés), minuteur de réponse initialisé à `st.seconds` ; remplace le tirage de question quand `st.draw === 'icebreaker'` (l'affichage de l'ancien tirage `question`/`member` reste inchangé).
  - `RS_KINDS.checkin = 'Check-in météo'` ; `RS_NEW.checkin` et `RS_NEW.icebreaker` (valeurs par défaut : 3 min / 4 min, 30 s, toutes catégories).

- [ ] **Step 1: Implémenter** les deux écrans et l'aiguillage, avec l'état de séance en mémoire (`RS.drawn`, `RS.checkin`) déjà utilisé pour les tirages et rechargé depuis `session.checkins` à l'ouverture.
- [ ] **Step 2: Vérifier** : `node --check web/retro.js` ; contrôle manuel d'une séance : pointer 3 membres sur des météos différentes, recharger l'animation (les réponses sont conservées), tirer 10 questions d'affilée sans doublon, filtrer sur une seule catégorie, tester une équipe sans membre. Si aucun navigateur n'est disponible, demander à l'utilisateur.
- [ ] **Step 3: Commit** `git commit -am "Rétro : écrans check-in météo et ice-breaker"`.

### Task 8: Éditeur de déroulé et gestion des questions

**Files:**
- Modify: `web/retro.js` (`retroEditor`, `stepHTML`, nouvelle fonction `retroQuestionsModal`)
- Modify: `web/style.css`

**Interfaces:**
- Consumes: routes questions (Task 5), types `checkin`/`icebreaker` (Task 2).
- Produces : `retroQuestionsModal(): Promise<void>` — fenêtre listant les questions par catégorie (onglets), case « masquée », bouton supprimer pour les questions personnalisées, formulaire d'ajout (texte + catégorie), compteur « n questions disponibles ». Dans l'éditeur d'étape : une étape `checkin` n'a que titre/durée/consigne ; une étape `icebreaker` ajoute les cases de catégories et le champ « Temps de réponse (s) » (10–120) et un lien « Gérer les questions » ouvrant `retroQuestionsModal`. Le bouton « Mes déroulés » reste ; ajouter « Questions du brise-glace » à côté dans la carte Atelier.

- [ ] **Step 1: Implémenter** ces écrans. **Step 2: Vérifier** : `node --check` ; contrôle manuel : ajouter une question, la masquer, vérifier qu'elle n'est plus tirée ; ajouter une étape ice-breaker à un déroulé et l'enregistrer ; ouvrir un ancien déroulé enregistré (avec un tirage `question`) sans erreur.
- [ ] **Step 3: Commit** `git commit -am "Rétro : édition du check-in et de l'ice-breaker, gestion des questions"`.

### Task 9: Choix de l'atelier et suggestion

**Files:**
- Modify: `web/retro.js` (`retroNewSession`)
- Modify: `web/app.js` (calcul des signaux)
- Modify: `web/style.css`

**Interfaces:**
- Consumes: `GET /retro/formats`, `GET /retro/templates` (modèles de l'équipe), `POST /retro/suggest` (Task 5) ; `S.retroCtx` (`cur`, `ps`, `rows`, `isCurrentSprint`).
- Produces : `retroSignals(ctx): { hasData, stormDays, openImpediments, goalMissed }` dans `web/app.js` — `hasData = ctx.ps.length > 0` ; `stormDays` = nombre de photos du sprint où la météo moyenne de l'équipe est brouillard ou orage (via `avgWeather` / `sprintStats`) ; `openImpediments` = impediments de l'équipe non levés rattachés au sprint (même filtre que `retroImpedimentsHTML`) ; `goalMissed` = `true` si au moins un objectif du sprint a `missedAt`, `false` si tous atteints, `null` sinon. Dans `retroNewSession` : onglets Classiques / Créatifs / Données du sprint / Mes ateliers, cartes (nom, aperçu des colonnes en pastilles colorées, description, durée, nombre de colonnes, mention « utilisé au sprint N » si `usage`), bandeau de suggestion (raison + badge « Suggéré » sur la carte, carte présélectionnée), message explicatif sous la liste (« Le fil conducteur est ajouté autour de l'atelier choisi »). Sans suggestion (`{}`), le premier format du catalogue est présélectionné et aucun bandeau n'est affiché. Les modèles de l'équipe se créent comme avant (étapes copiées telles quelles, sans fil conducteur ajouté).

- [ ] **Step 1: Implémenter** `retroSignals` et la nouvelle fenêtre de création. **Step 2: Vérifier** : `node --check` ; contrôle manuel : sprint avec photos (suggestion + raison cohérente), sprint sans photo (aucun bandeau), équipe sans séance (aucune mention « utilisé »), création d'une séance depuis un format du catalogue puis animation complète (check-in → ice-breaker → collecte → actions → clôture), création depuis « Mes ateliers ».
- [ ] **Step 3: Commit** `git commit -am "Rétro : choix de l'atelier par catalogue avec suggestion automatique"`.

### Task 10: Documentation et contrôle final

**Files:**
- Modify: `README.md`, `docs/LISEZMOI.txt`

- [ ] **Step 1:** Documenter la nouvelle animation (fil conducteur, check-in, ice-breaker et gestion des questions, catalogue, suggestion, historique d'usage) en reprenant le ton et la structure des sections existantes.
- [ ] **Step 2: Vérification finale** : `npm test` → tous les tests passent ; `node --check web/*.js` ; parcours manuel complet de la séance (clair et sombre) ; rouvrir une séance créée avant ce travail et vérifier qu'elle se joue.
- [ ] **Step 3: Commit** `git commit -am "Doc : nouvelle animation de rétrospective"` ; ouvrir la PR depuis `retro-animation-pro` (description : résumé par étape de livraison, tests lancés, ce qui n'a pas été vérifié visuellement).
