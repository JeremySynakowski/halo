#!/usr/bin/env python3
"""Génère un CSV de démonstration à importer dans Jira Cloud (projet Scrum « MET »).

Trois sprints : « MET Sprint 1 » (terminé), « MET Sprint 2 » (actif), « MET Sprint 3 » (à venir).
Les dates sont calculées à partir du jour de génération, pour que le sprint actif
contienne des sujets en retard, à échéance proche et terminés.

Usage :
    python3 scripts/jira_demo_csv.py jira-demo.csv [--assignees a@x.fr,b@x.fr,...]

Les adresses passées à --assignees doivent être celles de comptes membres du site
Jira ; elles sont attribuées à tour de rôle. Sans --assignees, aucun ticket n'est assigné.
"""
import argparse
import csv
import datetime as dt

S1, S2, S3 = 'MET Sprint 1', 'MET Sprint 2', 'MET Sprint 3'

# (id, parent, type, résumé, statut, sprint, échéance en jours ouvrés depuis aujourd'hui, priorité, étiquettes)
ISSUES = [
    # Sprint 1 : terminé
    (1, None, 'Story', "Créer un compte client avec adresse email", 'Done', S1, -12, 'High', 'compte'),
    (2, None, 'Story', "Se connecter avec email et mot de passe", 'Done', S1, -11, 'High', 'compte'),
    (3, None, 'Bug', "Le lien de confirmation d'inscription expire trop tôt", 'Done', S1, -10, 'Medium', 'compte'),
    (4, None, 'Task', "Mettre en place l'intégration continue", 'Done', S1, -13, 'Medium', 'technique'),
    (5, None, 'Story', "Réinitialiser son mot de passe oublié", 'Done', S1, -9, 'Medium', 'compte'),
    # Sprint 2 : actif (ordre = priorité du board)
    (10, None, 'Story', "Afficher le catalogue des produits avec pagination", 'In Progress', S2, -1, 'Highest', 'catalogue'),
    (11, 10, 'Sub-task', "API de pagination du catalogue", 'Done', S2, -2, 'High', 'catalogue'),
    (12, 10, 'Sub-task', "Composant de pagination côté interface", 'In Progress', S2, 1, 'High', 'catalogue'),
    (13, None, 'Story', "Filtrer les produits par catégorie et par prix", 'In Progress', S2, 3, 'High', 'catalogue'),
    (14, None, 'Bug', "Le panier se vide après reconnexion", 'In Progress', S2, -2, 'Highest', 'panier'),
    (15, None, 'Story', "Ajouter un produit au panier", 'Done', S2, -1, 'High', 'panier'),
    (16, None, 'Story', "Modifier la quantité d'un produit du panier", 'To Do', S2, 4, 'Medium', 'panier'),
    (17, None, 'Bug', "Les prix s'affichent sans le symbole €", 'To Do', S2, 2, 'Low', 'catalogue'),
    (18, None, 'Story', "Rechercher un produit par mot-clé", 'To Do', S2, 5, 'Medium', 'catalogue'),
    (19, None, 'Task', "Mettre à jour la librairie de paiement", 'To Do', S2, 5, 'Low', 'technique'),
    (20, None, 'Bug', "Erreur 500 sur la fiche produit sans image", 'Done', S2, -3, 'High', 'catalogue'),
    (21, None, 'Story', "Consulter l'historique de ses commandes", 'In Progress', S2, None, 'Medium', 'commande'),
    # Sprint 3 : à venir
    (30, None, 'Story', "Payer sa commande par carte bancaire", 'To Do', S3, 12, 'Highest', 'paiement'),
    (31, None, 'Story', "Recevoir un email de confirmation de commande", 'To Do', S3, 14, 'Medium', 'commande'),
    (32, None, 'Bug', "Le menu mobile ne se ferme pas", 'To Do', S3, None, 'Low', 'interface'),
    # Backlog (sans sprint)
    (40, None, 'Story', "Laisser un avis sur un produit", 'To Do', '', None, 'Low', 'catalogue'),
    (41, None, 'Story', "Gérer une liste de favoris", 'To Do', '', None, 'Low', 'compte'),
]


def workday(base, n):
    """Date à n jours ouvrés de base (n négatif : dans le passé)."""
    d, step = base, (1 if n >= 0 else -1)
    for _ in range(abs(n)):
        d += dt.timedelta(days=step)
        while d.weekday() >= 5:
            d += dt.timedelta(days=step)
    return d


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('sortie')
    ap.add_argument('--assignees', default='', help='adresses email séparées par des virgules')
    args = ap.parse_args()
    people = [a.strip() for a in args.assignees.split(',') if a.strip()]
    today = dt.date.today()
    fmt = lambda d: d.strftime('%Y-%m-%d 09:00') if d else ''

    with open(args.sortie, 'w', newline='', encoding='utf-8') as f:
        w = csv.writer(f)
        w.writerow(['Issue Id', 'Parent Id', 'Issue Type', 'Summary', 'Description', 'Status', 'Resolution',
                    'Date Resolved', 'Due Date', 'Sprint', 'Priority', 'Labels', 'Assignee'])
        for i, (iid, parent, typ, summary, status, sprint, due, prio, label) in enumerate(ISSUES):
            due_d = workday(today, due) if due is not None else None
            done = status == 'Done'
            resolved = min(due_d or today, today) if done else None
            w.writerow([iid, parent or '', typ, summary, f"Ticket de démonstration pour Météo équipe ({label}).",
                        status, 'Done' if done else '', fmt(resolved), fmt(due_d), sprint, prio, label,
                        people[i % len(people)] if people else ''])
    print(f'{len(ISSUES)} tickets écrits dans {args.sortie}')


if __name__ == '__main__':
    main()
