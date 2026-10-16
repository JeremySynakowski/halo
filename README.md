# Météo équipe

Outil du Scrum Master pour suivre la météo des sujets du sprint et celle de l'équipe, prendre une **photo du jour** à la fin du daily et diffuser une synthèse (PDF / PNG). Les sujets sont importés depuis le sprint Jira choisi (user stories et bugs par défaut).

Spécifications : [docs/specs/meteo-equipe-ears.md](docs/specs/meteo-equipe-ears.md)

## Lancer l'outil (Windows)

1. Récupérer le paquet `MeteoEquipe.zip` (voir « Construire le paquet ») et le décompresser où l'on veut.
2. Double-cliquer sur **`Lancer Meteo equipe.bat`**.

L'outil s'ouvre dans le navigateur par défaut. Une fenêtre « Meteo equipe » reste réduite dans la barre des tâches tant qu'il tourne : la fermer arrête l'outil, comme le bouton « Quitter ».

**Rien à installer, aucune signature numérique nécessaire** : le paquet contient `node.exe`, le moteur Node.js officiel, signé par son éditeur (OpenJS Foundation) et donc accepté par Smart App Control. L'application elle-même est du JavaScript exécuté par ce moteur.

Au premier lancement, choisissez un mot de passe, puis créez un profil client (URL Jira, adresse email, jeton d'API créé sur id.atlassian.com → Sécurité → Jetons d'API) et choisissez l'équipe (board Scrum).

Toutes les données sont dans le dossier `meteo-equipe-donnees/`, à côté du lanceur : copiez-le pour sauvegarder. Le jeton Jira y est chiffré avec DPAPI, pour le compte Windows courant uniquement.

**Linux, macOS ou WSL** : `./lancer.sh` (Node.js 22.15 ou plus récent requis).

## Utilisation au daily

1. **Tableau** : mettez à jour la météo et l'objectif du jour de chaque sujet, notez les points clés du daily.
2. **Tour de table** : chaque membre clique sur son nom et donne sa météo personnelle (ou se déclare absent).
3. **📸 Photo du jour** : fige l'état et génère la synthèse (PDF, PNG ou image à coller dans Teams). La synthèse ne contient aucun nom associé à une météo personnelle : seulement la répartition et la moyenne de l'équipe.

## Développement

Prérequis : Node.js 22.15+ (aucune dépendance npm).

- `npm start` : lance le serveur depuis les sources.
- `npm test` : tests unitaires des règles métier.
- `npm run package` : construit `dist/MeteoEquipe/` et `dist/MeteoEquipe.zip` (télécharge `node.exe` officiel pour Windows et vérifie son empreinte SHA-256).

Variables utiles : `METEO_DATA_DIR` (dossier de données), `METEO_NO_BROWSER=1` (ne pas ouvrir le navigateur).

Structure : serveur Node.js sans dépendance (`server/` : `main.js`, `api.js`, `logic.js`, `jira.js`, `store.js`, `secret.js`) qui sert l'interface web (`web/`). Le serveur n'écoute que sur 127.0.0.1.
