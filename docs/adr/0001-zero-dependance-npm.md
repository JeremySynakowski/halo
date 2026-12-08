# 0001. Zéro dépendance npm, Node natif

- Statut : acceptée
- Date : 2026-12-08

## Contexte

Halo est un outil local du Scrum Master, livré sous Windows avec `node/node.exe` (le Node officiel, signé par son éditeur) et lancé par un double-clic. Il n'y a rien à installer, aucun accès réseau obligatoire et aucune étape `npm install`. Les données restent sur le poste. Chaque dépendance ajouterait un paquet à installer, une surface d'attaque (chaîne d'approvisionnement) et un risque de ne plus démarrer hors ligne ou derrière un proxy d'entreprise.

## Décision

Le produit livré n'a **aucune dépendance npm** : le serveur (`server/`) n'utilise que les modules intégrés de Node (≥ 22.15), l'interface (`web/`) est du JavaScript natif sans bundler ni module. `package.json` ne déclare ni `dependencies` ni `devDependencies`.

## Conséquences

- Pas de `node_modules` dans le paquet ; le paquet se résume au dépôt et à `node/node.exe`.
- Il faut écrire soi-même ce qu'une bibliothèque ferait (routage HTTP, validation) ; on garde ces morceaux petits et testés.
- Toute proposition d'ajouter une dépendance au produit doit rouvrir cet ADR.

## Exceptions

- `lint/` et `e2e/` ont leur propre `package.json` : ESLint et Playwright servent au développement et à la CI, et ne sont jamais livrés.
- `web/vendor/` contient deux bibliothèques copiées telles quelles (`html2canvas`, `jspdf`) pour les exports PDF et PNG, sans passer par npm au démarrage.
