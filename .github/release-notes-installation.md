## Installer

1. Téléchargez **Halo.zip** dans les **Assets** de cette release (en bas de la page).
2. Débloquez le zip : clic droit sur `Halo.zip` → **Propriétés** → cochez **Débloquer** → **OK**.
3. Clic droit sur le zip → **Extraire tout…**, puis ouvrez le dossier **Halo** extrait.
4. Double-cliquez sur **Lancer Halo.bat**. Une fenêtre noire se réduit dans la barre des tâches : **laissez-la ouverte**, la fermer arrête Halo.
5. Halo s'ouvre dans votre navigateur à l'adresse `http://127.0.0.1:8787/` (un autre port est choisi automatiquement si celui-ci est occupé).

Rien à installer : le dossier `node` contient le `node.exe` officiel. Si Windows affiche l'avertissement SmartScreen, cliquez sur **Informations complémentaires**, puis sur **Exécuter quand même**.

## Mettre à jour

1. Dans Halo, **Paramètres → Sauvegardes → Sauvegarder maintenant** (par prudence).
2. Fermez Halo (bouton **Quitter**, ou fermez la fenêtre noire).
3. Téléchargez, débloquez et extrayez le nouveau `Halo.zip` comme ci-dessus.
4. Copiez le dossier **`meteo-equipe-donnees`** de l'ancien dossier Halo dans le nouveau, ou remplacez tous les fichiers de l'ancien dossier par ceux du nouveau **sauf** `meteo-equipe-donnees`.
5. Relancez avec **Lancer Halo.bat**. Vos données sont reprises automatiquement (une copie est prise avant toute conversion du format).

**Ce qui est conservé** : toutes vos données (équipes, historique, rétrospectives, réglages) sont dans le dossier `meteo-equipe-donnees`, à côté du lanceur. Le jeton Jira y est chiffré pour votre compte Windows : sur un autre compte ou un autre poste, il faut le ressaisir. Pour retrouver vos données sur plusieurs postes, activez **Paramètres → Synchronisation entre postes** (dossier OneDrive) ; le jeton Jira reste à saisir sur chaque poste.

**Version installée** : bouton **ⓘ À propos de Halo** dans l'application (ou palette Ctrl+K → « À propos de Halo »).
