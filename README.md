# Météo équipe

Outil du Scrum Master pour suivre la météo des sujets du sprint et celle de l'équipe, prendre une **photo du jour** à la fin du daily et diffuser une synthèse (PDF / PNG). Les sujets sont importés depuis le sprint Jira actif.

Spécifications : [docs/specs/meteo-equipe-ears.md](docs/specs/meteo-equipe-ears.md)

## Lancer l'outil

**Windows** : double-cliquer sur `MeteoEquipe.exe`. L'outil s'ouvre dans le navigateur par défaut.

> ⚠️ L'exécutable n'est pas encore signé numériquement. Sur un poste où **Smart App Control** ou une stratégie de contrôle d'application est active, Windows le bloque (« Une stratégie de contrôle d'application a bloqué ce fichier »). En attendant la signature, utiliser la version WSL ci-dessous.

**WSL / Linux** : `./dist/meteo-equipe` — l'outil s'ouvre dans le navigateur Windows.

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
