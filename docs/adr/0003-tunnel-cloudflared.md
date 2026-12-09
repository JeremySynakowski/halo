# 0003. Tunnel cloudflared pour joindre les participants

- Statut : acceptée
- Date : 2026-12-09

## Contexte

Pendant la rétro ou la météo du matin, les participants répondent depuis leur propre appareil. Certains sont hors du réseau du Scrum Master. Halo tourne sur un poste local, derrière un pare-feu, et ne doit exposer ni Jira, ni les réglages, ni les autres équipes, ni les sauvegardes. Il n'y a ni compte à créer ni service à héberger.

## Décision

Pour joindre des participants hors réseau, Halo lance le programme gratuit **cloudflared** (« quick tunnel » de Cloudflare : sans compte, adresse temporaire) vers un **écouteur séparé**, celui des participants, qui ne sert que les pages et routes de participation (`server/tunnel.js`, `server/live-control.js`). Le binaire n'est pas fourni avec Halo : il est cherché dans `outils/`, puis dans le PATH. S'il manque ou est bloqué, Halo affiche l'adresse du réseau local, qui suffit sur le même réseau ou en VPN.

## Conséquences

- Seul le port des participants est exposé, et seulement tant que la séance est ouverte ; le reste de l'API reste sur `127.0.0.1`.
- L'adresse change à chaque ouverture et n'a aucune garantie de durée : Halo gère l'arrêt du tunnel et le signale.
- Dépendance à un service tiers gratuit et à un binaire à télécharger (qui ne rentre pas dans le paquet, voir ADR 0001) ; les tests utilisent un faux binaire.
- Remplacer le fournisseur ne touche que `tunnel.js` : il suffit de lancer un autre programme et d'en lire l'adresse.
