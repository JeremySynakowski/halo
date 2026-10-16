package main

import "testing"

func TestIsDefaultType(t *testing.T) {
	for name, want := range map[string]bool{
		"Story": true, "User Story": true, "Récit": true, "Bug": true, "Bogue": true, "Anomalie": true,
		"Tâche": false, "Sous-tâche": false, "Epic": false, "Task": false,
	} {
		if got := isDefaultType(name); got != want {
			t.Errorf("isDefaultType(%q) = %v, attendu %v", name, got, want)
		}
	}
}

func TestShownTypeCustomSelection(t *testing.T) {
	team := &Team{IssueTypes: []string{"Tâche"}}
	if shownType(&Subject{JiraKey: "A-1", JiraType: "Bug"}, team) {
		t.Error("un bug ne doit pas être affiché quand seule « Tâche » est choisie")
	}
	if !shownType(&Subject{JiraKey: "A-2", JiraType: "tâche"}, team) {
		t.Error("la sélection doit ignorer la casse")
	}
	if !shownType(&Subject{Title: "manuel"}, team) {
		t.Error("un sujet manuel doit toujours être affiché")
	}
}
