# Météo équipe

Outil du Scrum Master pour suivre la météo des sujets du sprint et celle de l'équipe, prendre une **photo du jour** à la fin du daily et diffuser une synthèse (PDF / PNG). Les sujets sont importés depuis le sprint Jira choisi (user stories et bugs par défaut).

L'outil tourne en local sur le poste du Scrum Master et s'affiche dans son navigateur. Il n'y a **rien à installer** et **aucune signature numérique** n'est nécessaire : l'application est du JavaScript exécuté par `node.exe`, le moteur Node.js officiel, signé par son éditeur (OpenJS Foundation) et donc accepté par Windows, y compris avec Smart App Control.

Spécifications : [docs/specs/meteo-equipe-ears.md](docs/specs/meteo-equipe-ears.md)

---

## Installation

Choisissez le cas qui correspond à ce que vous avez récupéré.

### Cas 1 — Vous avez reçu le fichier `MeteoEquipe.zip` (recommandé)

Le zip contient tout, y compris `node.exe`.

1. **Débloquez le zip avant de l'extraire** (s'il vient d'un email, de Teams ou d'Internet) : clic droit sur `MeteoEquipe.zip` → **Propriétés** → cochez **Débloquer** en bas de l'onglet Général → **OK**. Sans cela, Windows peut afficher une alerte à chaque lancement.
2. Clic droit sur le zip → **Extraire tout…** → choisissez un dossier à vous, par exemple `Documents\MeteoEquipe`.
   > Ne lancez pas l'outil depuis l'aperçu du zip : il faut l'extraire.
3. Dans le dossier extrait, double-cliquez sur **`Lancer Meteo equipe.bat`**.

Si Windows affiche « Windows a protégé votre ordinateur », cliquez sur **Informations complémentaires** → **Exécuter quand même** (cela n'arrive plus si le zip a été débloqué à l'étape 1).

### Cas 2 — Vous récupérez le projet depuis GitHub

Le dépôt contient le code de l'application, mais **pas `node.exe`** (trop volumineux pour Git). Il faut donc fournir Node.js d'une des deux façons ci-dessous.

1. Récupérez le projet (le dépôt est privé : il faut y avoir été invité par son propriétaire) :
   - **sans Git** : sur la page GitHub du projet, bouton vert **Code** → **Download ZIP**, puis débloquez et extrayez le zip comme au cas 1 (étapes 1 et 2) ;
   - **avec Git** : `git clone https://github.com/JeremySynakowski/meteo-equipe.git`
2. Fournissez Node.js (version **22.15 ou plus récente**), au choix :
   - **Option A — sans installation (portable)** : téléchargez sur [nodejs.org/fr/download](https://nodejs.org/fr/download) le fichier **« Windows Binary (.zip) » x64**. Ouvrez-le, puis copiez **uniquement `node.exe`** dans un dossier nommé `node` à la racine du projet :
     ```
     meteo-equipe\
     ├── Lancer Meteo equipe.bat
     ├── node\
     │   └── node.exe      ← à copier ici
     ├── server\
     └── web\
     ```
   - **Option B — avec installation** : installez Node.js LTS depuis [nodejs.org](https://nodejs.org) (installateur Windows, droits administrateur généralement nécessaires).
3. Double-cliquez sur **`Lancer Meteo equipe.bat`**. Le lanceur utilise `node\node.exe` s'il existe, sinon le Node.js installé sur le poste.

### Cas 3 — Linux, macOS ou WSL

Avec Node.js 22.15+ installé, depuis le dossier du projet :

```bash
./lancer.sh
```

---

## Premier lancement

L'outil s'ouvre dans le navigateur par défaut, à l'adresse `http://127.0.0.1:8787/`.

1. **Choisissez un mot de passe** (8 caractères minimum). Vous seul pourrez vous connecter.
2. **Créez un profil client** :
   - URL de l'instance Jira, par exemple `https://entreprise.atlassian.net` ;
   - adresse email de votre compte Atlassian ;
   - jeton d'API : à créer sur [id.atlassian.com](https://id.atlassian.com/manage-profile/security/api-tokens) → **Sécurité** → **Créer et gérer les jetons d'API**.
3. **Choisissez l'équipe** (board Scrum) à suivre, puis ajoutez les membres dans le **Tour de table**.

## Au quotidien

- **Lancer** : double-clic sur `Lancer Meteo equipe.bat`. Une fenêtre « Meteo equipe » reste **réduite dans la barre des tâches** tant que l'outil tourne.
- **Arrêter** : bouton **⏻ Quitter** dans l'outil, ou fermer la fenêtre « Meteo equipe ».
- **Relancer alors qu'il tourne déjà** : un nouvel onglet s'ouvre simplement, sans deuxième instance.
- **Raccourci sur le Bureau** : clic droit sur le `.bat` → **Afficher d'autres options** → **Envoyer vers** → **Bureau (créer un raccourci)**.

### Utilisation au daily

1. **Tableau** : mettez à jour la météo et l'objectif du jour de chaque sujet, notez les points clés du daily.
2. **Tour de table** : chaque membre clique sur son nom et donne sa météo personnelle (ou se déclare absent). Si l'équipe remplit plutôt le classeur Excel en ligne (voir ci-dessous), cliquez sur **📥 Importer le tour de table Excel**.
3. **📸 Photo du jour** : fige l'état et génère la synthèse (PDF, PNG ou image à coller dans Teams). La synthèse ne contient aucun nom associé à une météo personnelle : seulement la répartition et la moyenne de l'équipe.

### Tour de table dans Excel en ligne (pour les membres sans accès à l'outil)

1. Générez le classeur de l'équipe : `python3 scripts/tour_de_table_xlsx.py "Tour de table.xlsx" --donnees meteo-equipe-donnees/donnees.json`, puis faites-le réenregistrer par Excel : `powershell -ExecutionPolicy Bypass -File scripts\normaliser-excel.ps1 "Tour de table.xlsx"`.
2. Déposez-le sur OneDrive, SharePoint ou dans l'onglet « Fichiers » du canal Teams, et partagez-le en modification.
3. Chaque jour, les membres remplissent leur ligne : météo, besoin d'aide, commentaire et **date du jour**.
4. Avant la photo du jour : dans Excel en ligne, **Fichier → Créer une copie → Télécharger une copie**, puis dans l'outil, Tour de table → **📥 Importer le tour de table Excel**. Un aperçu indique ce qui sera mis à jour avant confirmation. Seules les saisies datées du jour sont reprises.

## Données, sauvegarde et mise à jour

- Toutes les données sont dans le dossier **`meteo-equipe-donnees`**, créé à côté du lanceur au premier lancement. **Copiez ce dossier pour sauvegarder.**
- Le jeton Jira y est chiffré pour **votre compte Windows** : sur un autre poste ou un autre compte, il faudra le ressaisir (Paramètres → Profils client → Modifier).
- **Mettre à jour l'outil** : remplacez tous les fichiers par ceux de la nouvelle version **sauf le dossier `meteo-equipe-donnees`**. Les données sont reprises automatiquement.

## En cas de problème

| Symptôme | Que faire |
|---|---|
| La fenêtre s'ouvre puis affiche « Le lancement a échoué » | Consultez `meteo-equipe-donnees\journal.log`. Si Node.js est introuvable (cas 2), vérifiez la présence de `node\node.exe` ou l'installation de Node.js. |
| « Une stratégie de contrôle d'application a bloqué ce fichier » | Le poste interdit d'exécuter des programmes depuis un dossier personnel (stratégie d'entreprise). Demandez au service informatique d'autoriser `node.exe`, ou utilisez un autre poste. |
| Le navigateur ne s'ouvre pas | Ouvrez vous-même `http://127.0.0.1:8787/`. Si ce port était déjà pris, l'adresse exacte est indiquée dans la fenêtre « Meteo equipe » et dans `journal.log`. |
| « Identifiants Jira refusés » | Le jeton d'API est invalide ou expiré : créez-en un nouveau et saisissez-le dans Paramètres → Profils client → Modifier. |
| « Jira est injoignable » | Vérifiez l'URL Jira et votre accès réseau (VPN du client si nécessaire). |
| Mot de passe oublié | Arrêtez l'outil, puis dans `meteo-equipe-donnees\donnees.json` videz les valeurs de `passwordHash` et `passwordSalt` (`""`). Au lancement suivant, un nouveau mot de passe vous sera demandé. Les profils client, le jeton et l'historique sont conservés. |

---

## Développement

Prérequis : Node.js 22.15+ (aucune dépendance npm).

- `npm start` : lance le serveur depuis les sources.
- `npm test` : tests unitaires des règles métier.
- `npm run package` : construit `dist/MeteoEquipe/` et **`dist/MeteoEquipe.zip`**, le paquet à distribuer (télécharge `node.exe` officiel pour Windows et vérifie son empreinte SHA-256 ; nécessite bash, curl et python3, par exemple sous WSL).

Variables utiles : `METEO_DATA_DIR` (dossier de données), `METEO_NO_BROWSER=1` (ne pas ouvrir le navigateur).

Structure : serveur Node.js sans dépendance (`server/` : `main.js`, `api.js`, `logic.js`, `jira.js`, `store.js`, `secret.js`) qui sert l'interface web (`web/`). Le serveur n'écoute que sur 127.0.0.1.

---

Réalisé par Jérémy Synakowski sur une idée de Ludovic Piquet-Bacquet, octobre 2026.
