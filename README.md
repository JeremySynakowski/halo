# Météo équipe

Outil du Scrum Master pour suivre la météo des sujets du sprint et celle de l'équipe, prendre une **photo du jour** à la fin du daily et diffuser une synthèse (PDF / PNG). Les sujets sont importés depuis le sprint Jira actif.

Spécifications : [docs/specs/meteo-equipe-ears.md](docs/specs/meteo-equipe-ears.md)

## Lancer l'outil

**Windows (recommandé)** : double-cliquer sur **`Lancer Meteo equipe.bat`**. L'outil démarre dans WSL et s'ouvre dans le navigateur par défaut ; une fenêtre réduite « Meteo equipe » reste dans la barre des tâches tant qu'il tourne (la fermer arrête l'outil, comme le bouton « Quitter »). Aucune signature numérique n'est nécessaire : le lanceur passe par `wsl.exe`, signé par Microsoft.

Prérequis : WSL (Ubuntu) et l'exécutable Linux `dist/meteo-equipe` (généré par `./build.sh`).

**Depuis un terminal WSL** : `./lancer.sh`.

**Exécutable Windows** `MeteoEquipe.exe` : nécessite une signature numérique sur les postes où **Smart App Control** ou une stratégie de contrôle d'application est active (sinon : « Une stratégie de contrôle d'application a bloqué ce fichier »).

Au premier lancement, choisissez un mot de passe, puis créez un profil client (URL Jira, adresse email, jeton d'API créé sur id.atlassian.com → Sécurité → Jetons d'API) et choisissez le board Scrum.

Toutes les données sont dans le dossier `meteo-equipe-donnees/`, à côté de l'exécutable : copiez-le pour sauvegarder.

## Utilisation au daily

1. **Tableau** : mettez à jour la météo et l'objectif du jour de chaque sujet, notez les points clés du daily.
2. **Tour de table** : chaque membre clique sur son nom et donne sa météo personnelle.
3. **📸 Photo du jour** : fige l'état et génère la synthèse (PDF, PNG ou image à coller dans Teams). La synthèse ne contient aucun nom associé à une météo personnelle : seulement la répartition et la moyenne de l'équipe.

## Développement

Prérequis : Go 1.24+. `./build.sh` génère `dist/MeteoEquipe.exe` (Windows) et `dist/meteo-equipe` (Linux).

Variables utiles : `METEO_DATA_DIR` (dossier de données), `METEO_NO_BROWSER=1` (ne pas ouvrir le navigateur).

Structure : serveur Go (`main.go`, `api.go`, `logic.go`, `jira.go`, `store.go`) qui embarque l'interface web (`web/`). Le serveur n'écoute que sur 127.0.0.1 ; le jeton Jira est chiffré avec DPAPI sous Windows.
