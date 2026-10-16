#!/usr/bin/env python3
"""Génère le classeur Excel « Tour de table » : chaque membre de l'équipe y saisit sa météo du jour.

Le classeur reproduit la vue « Tour de table » de Météo équipe pour les personnes qui n'ont pas
accès à l'outil. Il est prévu pour Excel en ligne (OneDrive / SharePoint) : listes déroulantes,
formules et mises en forme conditionnelles uniquement, sans macro.

Usage : python3 scripts/tour_de_table_xlsx.py SORTIE.xlsx [--donnees donnees.json] [--equipe NOM]
Sans --donnees, le tableau est livré avec des lignes vides à compléter.

Avant de déposer le fichier sur OneDrive / SharePoint, faites-le réenregistrer par Excel (Windows) :
  powershell -ExecutionPolicy Bypass -File scripts\\normaliser-excel.ps1 SORTIE.xlsx
Les résultats des formules y sont alors stockés et le fichier s'ouvre directement dans Excel en ligne.
"""
import argparse
import json

from openpyxl import Workbook
from openpyxl.comments import Comment
from openpyxl.formatting.rule import FormulaRule
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation

FONT = "Arial"
EXTRA_ROWS = 10  # lignes vides pour de nouveaux membres
MAX_ROWS = 40

# Météo personnelle : libellé, icône, points (barème de la moyenne), signification, couleur de ligne.
WEATHERS = [
    ("Soleil", "☀️", 4, "Tout va bien, je suis serein", "FFF6D6"),
    ("Nuage", "☁️", 3, "Quelques difficultés, mais je gère", "E8EEF6"),
    ("Brouillard", "🌫️", 2, "Je manque de visibilité sur ma journée ou mes priorités", "EEEAF5"),
    ("Orage", "⛈️", 1, "Je suis bloqué ou en surcharge, j'ai peut-être besoin d'aide", "FBE1DC"),
]
ABSENT = ("Absent", "🏖️", "", "Absent(e) au daily aujourd'hui", "EDEDED")

ACCENT = "2F5BD3"
INPUT_FILL = PatternFill("solid", fgColor="FFFBE6")  # cellules à remplir par les membres
HEAD_FILL = PatternFill("solid", fgColor=ACCENT)
CARD_FILL = PatternFill("solid", fgColor="F4F6FA")
thin = Side(style="thin", color="D9DEE8")
BORDER = Border(left=thin, right=thin, top=thin, bottom=thin)


def font(**kw):
    kw.setdefault("name", FONT)
    return Font(**kw)


def load_members(path, team_name):
    with open(path, encoding="utf-8") as f:
        d = json.load(f)
    clients = d.get("clients") or []
    client = next((c for c in clients if c["id"] == d.get("activeClient")), clients[0] if clients else None)
    if not client:
        return "", []
    teams = client.get("teams") or []
    if team_name:
        team = next((t for t in teams if t.get("boardName") == team_name), None)
    else:
        team = next((t for t in teams if t["id"] == client.get("activeTeam")), teams[0] if teams else None)
    if not team:
        return "", []
    return team.get("boardName", ""), [m["name"] for m in team.get("members") or [] if m.get("active")]


def build(out, team_name, members):
    wb = Workbook()
    ws = wb.active
    ws.title = "Tour de table"
    lists = wb.create_sheet("Listes")
    guide = wb.create_sheet("Mode d'emploi")

    # ---------- Listes (référentiel des météos) ----------
    lists["A1"], lists["B1"], lists["C1"], lists["D1"] = "Météo", "Icône", "Points", "Signification"
    for c in "ABCD":
        lists[f"{c}1"].font = font(bold=True, color="FFFFFF")
        lists[f"{c}1"].fill = HEAD_FILL
    for i, (label, icon, pts, meaning, _) in enumerate(WEATHERS + [ABSENT], start=2):
        lists[f"A{i}"], lists[f"B{i}"], lists[f"D{i}"] = label, icon, meaning
        if pts != "":
            lists[f"C{i}"] = pts
        for c in "ABCD":
            lists[f"{c}{i}"].font = font()
    lists["A8"] = "Oui"
    lists["A10"] = "Barème de la moyenne : Soleil = 4, Nuage = 3, Brouillard = 2, Orage = 1 (identique à l'outil Météo équipe)."
    lists["A10"].font = font(italic=True, color="5D6779")
    for col, w in zip("ABCD", (14, 8, 9, 60)):
        lists.column_dimensions[col].width = w
    lists.sheet_state = "hidden"

    # ---------- Tour de table ----------
    first = 12
    last = first + MAX_ROWS - 1
    widths = {"A": 28, "B": 16, "C": 8, "D": 16, "E": 46, "F": 16, "G": 22, "H": 9}
    for col, w in widths.items():
        ws.column_dimensions[col].width = w

    ws["A1"] = f"⛅ Tour de table — {team_name}" if team_name else "⛅ Tour de table — Météo de l'équipe"
    ws["A1"].font = font(size=18, bold=True, color="1C2433")
    ws["A2"] = "Avant le daily, renseignez votre météo du jour sur VOTRE ligne : météo, besoin d'aide si orage, commentaire facultatif, et la date du jour (Ctrl + ;)."
    ws["A2"].font = font(size=10, color="5D6779")
    ws["A3"] = "⚠️ Ce fichier est visible par toute l'équipe : n'écrivez rien de confidentiel dans le commentaire."
    ws["A3"].font = font(size=10, color="7A5600")
    ws["G1"] = "Date du jour"
    ws["G1"].font = font(size=10, color="5D6779")
    ws["G1"].alignment = Alignment(horizontal="right")
    ws["H1"] = "=TODAY()"
    ws["H1"].number_format = "dd/mm/yyyy"
    ws["H1"].font = font(bold=True)
    ws.column_dimensions["H"].width = 12

    # Cartes de synthèse (lignes 5 à 9).
    rng = lambda col: f"${col}${first}:${col}${last}"  # noqa: E731
    ws["A5"] = "MÉTÉO DE L'ÉQUIPE"
    ws["A6"] = f'=IF(B6="","",IFERROR(INDEX(Listes!$B$2:$B$5,MATCH(IF(B6>=3.5,"Soleil",IF(B6>=2.5,"Nuage",IF(B6>=1.5,"Brouillard","Orage"))),Listes!$A$2:$A$5,0)),""))'
    ws["B6"] = f'=IF(COUNT({rng("H")})=0,"",ROUND(AVERAGE({rng("H")}),1))'
    ws["B6"].number_format = '0.0" / 4"'
    ws["A7"] = f'=IF(B6="","Météo de l\'équipe non disponible",IF(B6>=3.5,"Soleil",IF(B6>=2.5,"Nuage",IF(B6>=1.5,"Brouillard","Orage"))))'
    ws["A8"] = f'=COUNTIF({rng("G")},"À jour")&" réponse(s) sur "&(COUNTA({rng("A")})-COUNTIF({rng("G")},"Absent"))&" présent(s)"'
    ws["A6"].font = font(size=28)
    ws["B6"].font = font(size=20, bold=True)
    ws["A7"].font = font(bold=True)
    ws["A8"].font = font(size=10, color="5D6779")

    ws["D5"] = "RÉPARTITION"
    for i, (label, icon, *_rest) in enumerate(WEATHERS):
        r = 6 + i // 2
        c = "D" if i % 2 == 0 else "E"
        ws[f"{c}{r}"] = f'="{icon} {label} : "&COUNTIFS({rng("B")},"{label}",{rng("G")},"À jour")'
        ws[f"{c}{r}"].font = font(size=11)
    ws["D8"] = f'="🏖️ Absent(s) : "&COUNTIF({rng("G")},"Absent")'
    ws["E8"] = f'="🙋 Besoin d\'aide : "&COUNTIFS({rng("D")},"Oui",{rng("B")},"Orage",{rng("G")},"À jour")'
    ws["D8"].font = ws["E8"].font = font(size=11)
    for cell in ("A5", "D5"):
        ws[cell].font = font(size=9, bold=True, color="5D6779")
    for row in range(5, 10):
        for col in "ABCDEFGH":
            ws[f"{col}{row}"].fill = CARD_FILL
    ws.row_dimensions[6].height = 38

    # En-tête du tableau.
    headers = ["Membre", "Météo du jour", "", "J'ai besoin d'aide", "Commentaire (facultatif)", "Date de saisie", "Statut", "Points"]
    for i, h in enumerate(headers, start=1):
        cell = ws.cell(row=first - 1, column=i, value=h)
        cell.font = font(bold=True, color="FFFFFF")
        cell.fill = HEAD_FILL
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        cell.border = BORDER
    ws.row_dimensions[first - 1].height = 30
    ws.cell(row=first - 1, column=4).comment = Comment("À remplir uniquement si votre météo est « Orage ».", "Météo équipe")
    ws.cell(row=first - 1, column=6).comment = Comment("Saisissez la date du jour (raccourci Ctrl + ;). Une saisie d'un autre jour compte comme « Non renseignée ».", "Météo équipe")
    ws.cell(row=first - 1, column=8).comment = Comment("Calculé : Soleil = 4, Nuage = 3, Brouillard = 2, Orage = 1. Sert à la moyenne de l'équipe.", "Météo équipe")

    rows = members + [""] * max(EXTRA_ROWS, 0)
    for idx in range(MAX_ROWS):
        r = first + idx
        if idx < len(rows) and rows[idx]:
            ws[f"A{r}"] = rows[idx]
        ws[f"C{r}"] = f'=IF(G{r}="À jour",IFERROR(INDEX(Listes!$B$2:$B$6,MATCH(B{r},Listes!$A$2:$A$6,0)),""),IF(G{r}="Absent","🏖️",IF(A{r}="","","❔")))'
        ws[f"G{r}"] = f'=IF(A{r}="","",IF(OR(B{r}="",F{r}<>TODAY()),"Non renseignée",IF(B{r}="Absent","Absent","À jour")))'
        ws[f"H{r}"] = f'=IF(AND(G{r}="À jour",B{r}<>"Absent"),IFERROR(INDEX(Listes!$C$2:$C$5,MATCH(B{r},Listes!$A$2:$A$5,0)),""),"")'
        ws[f"F{r}"].number_format = "dd/mm/yyyy"
        for col in "ABCDEFGH":
            cell = ws[f"{col}{r}"]
            cell.font = font(size=11 if col != "C" else 16)
            cell.border = BORDER
            cell.alignment = Alignment(vertical="center", horizontal="center" if col in "CDFGH" else "left", wrap_text=(col == "E"))
            if col in "ABDEF":
                cell.fill = INPUT_FILL
        ws.row_dimensions[r].height = 24

    # Listes déroulantes et contrôle de la date.
    dv_w = DataValidation(type="list", formula1="=Listes!$A$2:$A$6", allow_blank=True, showErrorMessage=True,
                          errorTitle="Météo inconnue", error="Choisissez Soleil, Nuage, Brouillard, Orage ou Absent dans la liste.",
                          promptTitle="Météo du jour", prompt="Soleil, Nuage, Brouillard, Orage, ou Absent", showInputMessage=True)
    dv_help = DataValidation(type="list", formula1="=Listes!$A$8", allow_blank=True, showErrorMessage=True,
                             errorTitle="Valeur inconnue", error="Choisissez « Oui » ou laissez vide.")
    dv_date = DataValidation(type="date", operator="greaterThan", formula1="DATE(2020,1,1)", allow_blank=True, showErrorMessage=True,
                             errorTitle="Date invalide", error="Saisissez la date du jour, par exemple avec Ctrl + ;")
    for dv, col in ((dv_w, "B"), (dv_help, "D"), (dv_date, "F")):
        dv.add(f"{col}{first}:{col}{last}")
        ws.add_data_validation(dv)

    # Couleurs de ligne selon la météo (uniquement pour une saisie du jour), statut en gris sinon.
    data = f"A{first}:H{last}"
    for label, _icon, _pts, _m, color in WEATHERS + [ABSENT]:
        # Dans une mise en forme conditionnelle, Excel lit la couleur de fond d'un remplissage plein dans bgColor.
        ws.conditional_formatting.add(data, FormulaRule(formula=[f'AND($G{first}<>"Non renseignée",$B{first}="{label}")'],
                                                        fill=PatternFill(fill_type="solid", start_color=color, end_color=color, bgColor=color),
                                                        stopIfTrue=True))
    ws.conditional_formatting.add(f"G{first}:G{last}", FormulaRule(formula=[f'$G{first}="Non renseignée"'],
                                                                   font=Font(name=FONT, italic=True, color="8A93A6")))
    ws.conditional_formatting.add(f"D{first}:D{last}", FormulaRule(formula=[f'AND($D{first}="Oui",$B{first}<>"Orage")'],
                                                                   font=Font(name=FONT, color="B03A26", strike=True)))

    ws.freeze_panes = f"A{first}"
    ws.sheet_view.showGridLines = False
    # Protection sans mot de passe : seules les cellules de saisie (fond jaune pâle) sont modifiables.
    from openpyxl.styles import Protection
    for idx in range(MAX_ROWS):
        for col in "ABDEF":
            ws[f"{col}{first + idx}"].protection = Protection(locked=False)
    ws.protection.sheet = True
    ws.protection.formatCells = False
    ws.protection.formatColumns = False
    ws.protection.formatRows = False
    ws.protection.autoFilter = False
    ws.protection.sort = False

    # ---------- Mode d'emploi ----------
    guide.column_dimensions["A"].width = 4
    guide.column_dimensions["B"].width = 26
    guide.column_dimensions["C"].width = 70
    lines = [
        ("⛅ Mode d'emploi du tour de table", font(size=16, bold=True)),
        ("", None),
        ("Chaque jour, avant le daily :", font(bold=True)),
        ("1. Ouvrez l'onglet « Tour de table » et trouvez votre ligne (ajoutez votre nom sur une ligne vide si besoin).", font()),
        ("2. Colonne « Météo du jour » : choisissez votre météo dans la liste, ou « Absent ».", font()),
        ("3. Si vous êtes en Orage et avez besoin d'aide, choisissez « Oui » dans « J'ai besoin d'aide ».", font()),
        ("4. Ajoutez un commentaire si vous le souhaitez (visible par toute l'équipe).", font()),
        ("5. Colonne « Date de saisie » : saisissez la date du jour (Ctrl + ;). Sans la date du jour, votre météo compte comme « Non renseignée ».", font()),
        ("", None),
        ("Seules les cellules sur fond jaune pâle sont modifiables ; le reste est calculé automatiquement.", font(italic=True, color="5D6779")),
        ("La moyenne de l'équipe (sur 4) exclut les absents et les météos non renseignées, comme dans l'outil du Scrum Master.", font(italic=True, color="5D6779")),
    ]
    for i, (text, f) in enumerate(lines, start=1):
        guide[f"B{i}"] = text
        if f:
            guide[f"B{i}"].font = f
    r = len(lines) + 2
    guide[f"B{r}"] = "Les météos"
    guide[f"B{r}"].font = font(bold=True)
    for i, (label, icon, _pts, meaning, color) in enumerate(WEATHERS + [ABSENT], start=r + 1):
        guide[f"B{i}"], guide[f"C{i}"] = f"{icon} {label}", meaning
        for col in "BC":
            guide[f"{col}{i}"].font = font()
            guide[f"{col}{i}"].fill = PatternFill("solid", fgColor=color)
    r = r + len(WEATHERS) + 3
    guide[f"B{r}"] = "Exemple de ligne remplie"
    guide[f"B{r}"].font = font(bold=True)
    example = [("Membre", "Camille Martin"), ("Météo du jour", "Orage"), ("J'ai besoin d'aide", "Oui"),
               ("Commentaire", "Bloquée par l'accès à l'API de paiement"), ("Date de saisie", "(date du jour, Ctrl + ;)")]
    for j, (field, value) in enumerate(example, start=r + 1):
        guide[f"B{j}"], guide[f"C{j}"] = field, value
        guide[f"B{j}"].font = font(bold=True, color="FFFFFF")
        guide[f"B{j}"].fill = HEAD_FILL
        guide[f"C{j}"].font = font()
        guide[f"C{j}"].fill = PatternFill("solid", fgColor="FBE1DC")
        for col in "BC":
            guide[f"{col}{j}"].border = BORDER
    guide.sheet_view.showGridLines = False

    for sheet in (ws, guide):
        sheet.sheet_properties.tabColor = ACCENT
    wb.active = 0
    # Excel (bureau ou en ligne) recalcule toutes les formules à l'ouverture.
    from openpyxl.workbook.properties import CalcProperties
    wb.calculation = CalcProperties(fullCalcOnLoad=True)
    wb.save(out)


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("sortie")
    ap.add_argument("--donnees", help="fichier donnees.json de Météo équipe, pour pré-remplir les membres")
    ap.add_argument("--equipe", help="nom de l'équipe (board) ; par défaut l'équipe active")
    args = ap.parse_args()
    team, members = ("", [])
    if args.donnees:
        team, members = load_members(args.donnees, args.equipe)
    if len(members) + EXTRA_ROWS > MAX_ROWS:
        raise SystemExit(f"Trop de membres ({len(members)}) : augmentez MAX_ROWS.")
    build(args.sortie, args.equipe or team, members)
    print(f"Classeur créé : {args.sortie} ({len(members)} membre(s) pré-rempli(s))")


if __name__ == "__main__":
    main()
