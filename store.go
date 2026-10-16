package main

import (
	"encoding/json"
	"errors"
	"os"
	"sync"
	"time"
)

// Valeurs de météo, de la plus grave à la meilleure.
var weathers = []string{"orage", "brouillard", "nuage", "soleil"}

func validWeather(w string) bool {
	for _, v := range weathers {
		if v == w {
			return true
		}
	}
	return false
}

// gravity : 0 = orage (le plus grave) … 3 = soleil.
func gravity(w string) int {
	for i, v := range weathers {
		if v == w {
			return i
		}
	}
	return 3
}

// score : barème de la météo moyenne (Soleil = 4 … Orage = 1).
func score(w string) int { return gravity(w) + 1 }

type Data struct {
	PasswordHash string    `json:"passwordHash"`
	PasswordSalt string    `json:"passwordSalt"`
	ActiveClient string    `json:"activeClient"`
	SyncMinutes  int       `json:"syncMinutes"`
	Clients      []*Client `json:"clients"`
}

// Client : connexion à l'instance Jira d'un client ; contient une ou plusieurs équipes.
type Client struct {
	ID          string  `json:"id"`
	Name        string  `json:"name"`
	JiraURL     string  `json:"jiraUrl"`
	Email       string  `json:"email"`
	TokenEnc    string  `json:"tokenEnc"`
	TokenHint   string  `json:"tokenHint"`
	TokenExpiry string  `json:"tokenExpiry"`
	Archived    bool    `json:"archived"`
	ActiveTeam  string  `json:"activeTeam"`
	Teams       []*Team `json:"teams"`

	// Champs de la version 0.1 (un seul board par client), migrés vers Teams au chargement.
	LegacyBoardID   int        `json:"boardId,omitempty"`
	LegacyBoardName string     `json:"boardName,omitempty"`
	LegacySprint    *Sprint    `json:"sprint,omitempty"`
	LegacySubjects  []*Subject `json:"subjects,omitempty"`
	LegacyMembers   []*Member  `json:"members,omitempty"`
	LegacyDaily     *Daily     `json:"daily,omitempty"`
	LegacyPhotos    []*Photo   `json:"photos,omitempty"`
}

// Team : une équipe = un board Scrum Jira, avec ses sujets, ses membres et son historique.
type Team struct {
	ID               string    `json:"id"`
	BoardID          int       `json:"boardId"`
	BoardName        string    `json:"boardName"`
	SelectedSprintID int       `json:"selectedSprintId"` // 0 = suivre automatiquement le sprint actif
	IssueTypes       []string  `json:"issueTypes"`       // types de tickets affichés ; vide = user stories et bugs
	Sprint           *Sprint   `json:"sprint"`
	LastSync         time.Time `json:"lastSync"`
	LastSyncError    string    `json:"lastSyncError"`

	Subjects []*Subject `json:"subjects"`
	Members  []*Member  `json:"members"`
	Daily    Daily      `json:"daily"`
	Photos   []*Photo   `json:"photos"`
}

type Sprint struct {
	ID    int    `json:"id"`
	Name  string `json:"name"`
	State string `json:"state"`
	Start string `json:"start"`
	End   string `json:"end"`
}

type Subject struct {
	ID                 string     `json:"id"`
	JiraKey            string     `json:"jiraKey"`
	JiraURL            string     `json:"jiraUrl"`
	JiraStatus         string     `json:"jiraStatus"`
	JiraType           string     `json:"jiraType"`
	Title              string     `json:"title"`
	Objective          string     `json:"objective"`
	Owner              string     `json:"owner"`
	TargetDate         string     `json:"targetDate"`
	InitialTargetDate  string     `json:"initialTargetDate"`
	Weather            string     `json:"weather"`
	WeatherComment     string     `json:"weatherComment"`
	DailyObjective     string     `json:"dailyObjective"`
	PrevDailyObjective string     `json:"prevDailyObjective"`
	Status             string     `json:"status"` // actif, termine, hors_sprint, archive
	SprintIDs          []int      `json:"sprintIds"`
	Revisions          []Revision `json:"revisions"`
	Alerts             []*Alert   `json:"alerts"`
	History            []Change   `json:"history"`
	CreatedAt          time.Time  `json:"createdAt"`
}

type Revision struct {
	At          time.Time `json:"at"`
	From        string    `json:"from"`
	To          string    `json:"to"`
	Reason      string    `json:"reason"`
	RequestedBy string    `json:"requestedBy"`
}

type Alert struct {
	ID         string     `json:"id"`
	Reason     string     `json:"reason"`
	RaisedBy   string     `json:"raisedBy"`
	CreatedAt  time.Time  `json:"createdAt"`
	ResolvedAt *time.Time `json:"resolvedAt"`
	Resolution string     `json:"resolution"`
}

type Change struct {
	At    time.Time `json:"at"`
	Field string    `json:"field"`
	From  string    `json:"from"`
	To    string    `json:"to"`
}

type Member struct {
	ID     string `json:"id"`
	Name   string `json:"name"`
	Active bool   `json:"active"`
}

type Personal struct {
	Weather  string    `json:"weather"`
	Comment  string    `json:"comment"`
	NeedHelp bool      `json:"needHelp"`
	BySM     bool      `json:"bySM"`
	At       time.Time `json:"at"`
}

type Daily struct {
	Date      string               `json:"date"`
	Personal  map[string]*Personal `json:"personal"`
	Absent    map[string]bool      `json:"absent"`
	KeyPoints string               `json:"keyPoints"`
}

type Photo struct {
	ID          string            `json:"id"`
	Date        string            `json:"date"`
	TakenAt     time.Time         `json:"takenAt"`
	SprintID    int               `json:"sprintId"`
	SprintName  string            `json:"sprintName"`
	SprintEnd   string            `json:"sprintEnd"`
	DaysLeft    int               `json:"daysLeft"`
	ClientName  string            `json:"clientName"`
	TeamName    string            `json:"teamName"`
	Replaced    bool              `json:"replaced"`
	LastSync    time.Time         `json:"lastSync"`
	SyncWarning string            `json:"syncWarning"`
	Subjects    []SnapSubject     `json:"subjects"`
	Team        TeamStats         `json:"team"`
	Personal    map[string]string `json:"personal"` // nom du membre -> météo ; usage interne uniquement
	KeyPoints   string            `json:"keyPoints"`
	Changes     Changes           `json:"changes"`
}

type SnapSubject struct {
	ID                string   `json:"id"`
	JiraKey           string   `json:"jiraKey"`
	JiraType          string   `json:"jiraType"`
	Title             string   `json:"title"`
	Owner             string   `json:"owner"`
	Weather           string   `json:"weather"`
	WeatherComment    string   `json:"weatherComment"`
	Objective         string   `json:"objective"`
	DailyObjective    string   `json:"dailyObjective"`
	TargetDate        string   `json:"targetDate"`
	InitialTargetDate string   `json:"initialTargetDate"`
	RevisionCount     int      `json:"revisionCount"`
	Overdue           bool     `json:"overdue"`
	OpenAlerts        []string `json:"openAlerts"`
}

type TeamStats struct {
	Avg       *float64       `json:"avg"`
	Counts    map[string]int `json:"counts"`
	Responses int            `json:"responses"`
	Present   int            `json:"present"`
}

type Changes struct {
	First          bool     `json:"first"`
	PrevDate       string   `json:"prevDate"`
	Degraded       []string `json:"degraded"`
	Improved       []string `json:"improved"`
	Revised        []string `json:"revised"`
	AlertsOpened   []string `json:"alertsOpened"`
	AlertsResolved []string `json:"alertsResolved"`
	TeamAvgPrev    *float64 `json:"teamAvgPrev"`
}

type Store struct {
	mu   sync.Mutex
	path string
	D    Data
}

func LoadStore(path string) (*Store, error) {
	s := &Store{path: path}
	b, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return s, nil
	}
	if err != nil {
		return nil, err
	}
	if err := json.Unmarshal(b, &s.D); err != nil {
		return nil, err
	}
	s.migrate()
	return s, nil
}

func (s *Store) migrate() {
	if s.D.SyncMinutes == 0 {
		s.D.SyncMinutes = 15
	}
	for _, c := range s.D.Clients {
		if len(c.Teams) == 0 && (c.LegacyBoardID != 0 || len(c.LegacySubjects) > 0 || len(c.LegacyMembers) > 0) {
			t := &Team{ID: newID(), BoardID: c.LegacyBoardID, BoardName: c.LegacyBoardName, Sprint: c.LegacySprint,
				Subjects: c.LegacySubjects, Members: c.LegacyMembers, Photos: c.LegacyPhotos}
			if c.LegacyDaily != nil {
				t.Daily = *c.LegacyDaily
			}
			for _, sub := range t.Subjects {
				if t.Sprint != nil && sub.JiraKey != "" && len(sub.SprintIDs) == 0 {
					sub.SprintIDs = []int{t.Sprint.ID}
				}
			}
			c.Teams = []*Team{t}
			c.ActiveTeam = t.ID
		}
		c.LegacyBoardID, c.LegacyBoardName, c.LegacySprint = 0, "", nil
		c.LegacySubjects, c.LegacyMembers, c.LegacyDaily, c.LegacyPhotos = nil, nil, nil, nil
	}
}

// Save écrit les données de façon atomique ; l'appelant détient s.mu.
func (s *Store) Save() error {
	b, err := json.MarshalIndent(&s.D, "", "  ")
	if err != nil {
		return err
	}
	tmp := s.path + ".tmp"
	if err := os.WriteFile(tmp, b, 0600); err != nil {
		return err
	}
	return os.Rename(tmp, s.path)
}

func (s *Store) client(id string) *Client {
	for _, c := range s.D.Clients {
		if c.ID == id {
			return c
		}
	}
	return nil
}

func (c *Client) team(id string) *Team {
	for _, t := range c.Teams {
		if t.ID == id {
			return t
		}
	}
	return nil
}

func (t *Team) subject(id string) *Subject {
	for _, x := range t.Subjects {
		if x.ID == id {
			return x
		}
	}
	return nil
}

func (t *Team) member(id string) *Member {
	for _, m := range t.Members {
		if m.ID == id {
			return m
		}
	}
	return nil
}
