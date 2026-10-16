package main

import (
	"crypto/rand"
	"encoding/hex"
	"math"
	"sort"
	"strings"
	"time"
)

const dateFmt = "2006-01-02"

func newID() string {
	b := make([]byte, 8)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

func isWeekend(t time.Time) bool {
	return t.Weekday() == time.Saturday || t.Weekday() == time.Sunday
}

// rollover remet à zéro les saisies du daily au premier accès d'une nouvelle journée (SUJ-09, MEP-12).
func rollover(t *Team, now time.Time) bool {
	today := now.Format(dateFmt)
	if t.Daily.Date == today {
		return false
	}
	for _, s := range t.Subjects {
		if s.DailyObjective != "" {
			s.PrevDailyObjective = s.DailyObjective
		}
		s.DailyObjective = ""
	}
	t.Daily = Daily{Date: today, Personal: map[string]*Personal{}, Absent: map[string]bool{}}
	return true
}

// inSprint : le sujet appartient-il au sprint affiché ? Les sujets manuels sans sprint sont toujours visibles.
func inSprint(s *Subject, t *Team) bool {
	if len(s.SprintIDs) == 0 {
		return true
	}
	if t.Sprint == nil {
		return false
	}
	for _, id := range s.SprintIDs {
		if id == t.Sprint.ID {
			return true
		}
	}
	return false
}

// isDefaultType reconnaît les user stories et les bugs, quelle que soit la langue de l'instance Jira.
func isDefaultType(name string) bool {
	n := strings.ToLower(name)
	for _, k := range []string{"story", "récit", "recit", "histoire", "bug", "bogue", "anomalie"} {
		if strings.Contains(n, k) {
			return true
		}
	}
	return false
}

// shownType : le sujet est-il d'un type affiché pour l'équipe ? Par défaut, les user stories et les bugs.
// Les sujets créés à la main sont toujours affichés.
func shownType(s *Subject, t *Team) bool {
	if s.JiraKey == "" {
		return true
	}
	if len(t.IssueTypes) == 0 {
		return isDefaultType(s.JiraType)
	}
	for _, ty := range t.IssueTypes {
		if strings.EqualFold(ty, s.JiraType) {
			return true
		}
	}
	return false
}

// visible : le sujet apparaît-il sur le tableau et dans la photo du jour ?
func visible(s *Subject, t *Team) bool { return inSprint(s, t) && shownType(s, t) }

func addSprint(s *Subject, id int) {
	for _, x := range s.SprintIDs {
		if x == id {
			return
		}
	}
	s.SprintIDs = append(s.SprintIDs, id)
}

func (s *Subject) record(field, from, to string, now time.Time) {
	if from == to {
		return
	}
	s.History = append(s.History, Change{At: now, Field: field, From: from, To: to})
}

func (s *Subject) openAlerts() []*Alert {
	var out []*Alert
	for _, a := range s.Alerts {
		if a.ResolvedAt == nil {
			out = append(out, a)
		}
	}
	return out
}

// applySync intègre le sprint affiché et ses tickets ; renvoie les assignés absents de la liste des membres (MEP-02).
func applySync(t *Team, jiraURL string, sprint *Sprint, issues []Issue, now time.Time) []string {
	t.Sprint = sprint
	t.LastSync = now
	t.LastSyncError = ""
	if sprint == nil {
		return nil
	}
	byKey := map[string]*Subject{}
	for _, s := range t.Subjects {
		if s.JiraKey != "" {
			byKey[s.JiraKey] = s
		}
	}
	seen := map[string]bool{}
	base := strings.TrimRight(jiraURL, "/")
	for _, is := range issues {
		seen[is.Key] = true
		s := byKey[is.Key]
		if s == nil {
			target := is.DueDate
			if target == "" {
				target = sprint.End
			}
			s = &Subject{ID: newID(), JiraKey: is.Key, Weather: "soleil", Status: "actif",
				TargetDate: target, InitialTargetDate: target, CreatedAt: now}
			t.Subjects = append(t.Subjects, s)
		}
		addSprint(s, sprint.ID)
		s.JiraURL = base + "/browse/" + is.Key
		s.JiraStatus = is.Status
		s.JiraType = is.Type
		s.record("titre", s.Title, is.Summary, now)
		s.Title = is.Summary
		if is.Assignee != "" {
			s.record("responsable", s.Owner, is.Assignee, now)
			s.Owner = is.Assignee
		}
		if s.Status == "hors_sprint" {
			s.Status = "actif"
		}
	}
	for _, s := range t.Subjects {
		if s.JiraKey != "" && !seen[s.JiraKey] && s.Status == "actif" && inSprint(s, t) {
			s.Status = "hors_sprint"
		}
	}
	known := map[string]bool{}
	for _, m := range t.Members {
		known[strings.ToLower(m.Name)] = true
	}
	var missing []string
	for _, is := range issues {
		n := is.Assignee
		if n != "" && !known[strings.ToLower(n)] {
			known[strings.ToLower(n)] = true
			missing = append(missing, n)
		}
	}
	return missing
}

func daysLeft(now time.Time, end string) int {
	e, err := time.ParseInLocation(dateFmt, end, now.Location())
	if err != nil {
		return 0
	}
	n := 0
	for d := now.AddDate(0, 0, 1); !d.After(e.Add(23 * time.Hour)); d = d.AddDate(0, 0, 1) {
		if !isWeekend(d) {
			n++
		}
	}
	return n
}

func teamStats(t *Team) TeamStats {
	st := TeamStats{Counts: map[string]int{}}
	sum := 0
	for _, m := range t.Members {
		if !m.Active || t.Daily.Absent[m.ID] {
			continue
		}
		st.Present++
		if p := t.Daily.Personal[m.ID]; p != nil && validWeather(p.Weather) {
			st.Responses++
			st.Counts[p.Weather]++
			sum += score(p.Weather)
		}
	}
	if st.Responses > 0 {
		avg := math.Round(float64(sum)/float64(st.Responses)*10) / 10
		st.Avg = &avg
	}
	return st
}

func buildPhoto(c *Client, t *Team, now time.Time, syncWarning string) *Photo {
	today := now.Format(dateFmt)
	p := &Photo{ID: newID(), Date: today, TakenAt: now, ClientName: c.Name, TeamName: t.BoardName,
		LastSync: t.LastSync, SyncWarning: syncWarning, KeyPoints: t.Daily.KeyPoints,
		Team: teamStats(t), Personal: map[string]string{}}
	if t.Sprint != nil {
		p.SprintID, p.SprintName, p.SprintEnd = t.Sprint.ID, t.Sprint.Name, t.Sprint.End
		p.DaysLeft = daysLeft(now, t.Sprint.End)
	} else {
		p.SprintName = "Hors sprint"
	}
	for _, m := range t.Members {
		if per := t.Daily.Personal[m.ID]; per != nil && m.Active && !t.Daily.Absent[m.ID] {
			p.Personal[m.Name] = per.Weather
		}
	}
	for _, s := range t.Subjects {
		if s.Status != "actif" || !visible(s, t) {
			continue
		}
		ss := SnapSubject{ID: s.ID, JiraKey: s.JiraKey, JiraType: s.JiraType, Title: s.Title, Owner: s.Owner, Weather: s.Weather,
			WeatherComment: s.WeatherComment, Objective: s.Objective, DailyObjective: s.DailyObjective,
			TargetDate: s.TargetDate, InitialTargetDate: s.InitialTargetDate, RevisionCount: len(s.Revisions),
			Overdue: s.TargetDate != "" && s.TargetDate < today}
		for _, a := range s.openAlerts() {
			ss.OpenAlerts = append(ss.OpenAlerts, a.Reason)
		}
		p.Subjects = append(p.Subjects, ss)
	}
	sort.SliceStable(p.Subjects, func(i, j int) bool {
		a, b := p.Subjects[i], p.Subjects[j]
		if gravity(a.Weather) != gravity(b.Weather) {
			return gravity(a.Weather) < gravity(b.Weather)
		}
		return len(a.OpenAlerts) > 0 && len(b.OpenAlerts) == 0
	})

	var prev *Photo
	for _, ph := range t.Photos {
		if !ph.Replaced && ph.Date < today && (prev == nil || ph.Date > prev.Date) {
			prev = ph
		}
	}
	if prev == nil {
		p.Changes.First = true
		return p
	}
	p.Changes.PrevDate = prev.Date
	p.Changes.TeamAvgPrev = prev.Team.Avg
	prevByID := map[string]SnapSubject{}
	for _, s := range prev.Subjects {
		prevByID[s.ID] = s
	}
	for _, s := range p.Subjects {
		old, ok := prevByID[s.ID]
		if !ok {
			continue
		}
		label := subjectLabel(s)
		if gravity(s.Weather) < gravity(old.Weather) {
			p.Changes.Degraded = append(p.Changes.Degraded, label+" : "+old.Weather+" → "+s.Weather)
		} else if gravity(s.Weather) > gravity(old.Weather) {
			p.Changes.Improved = append(p.Changes.Improved, label+" : "+old.Weather+" → "+s.Weather)
		}
		if old.TargetDate != s.TargetDate {
			p.Changes.Revised = append(p.Changes.Revised, label+" : "+old.TargetDate+" → "+s.TargetDate)
		}
	}
	for _, s := range t.Subjects {
		if !visible(s, t) {
			continue
		}
		for _, a := range s.Alerts {
			if a.CreatedAt.After(prev.TakenAt) {
				p.Changes.AlertsOpened = append(p.Changes.AlertsOpened, subjectLabel(SnapSubject{JiraKey: s.JiraKey, Title: s.Title})+" : "+a.Reason)
			}
			if a.ResolvedAt != nil && a.ResolvedAt.After(prev.TakenAt) {
				p.Changes.AlertsResolved = append(p.Changes.AlertsResolved, subjectLabel(SnapSubject{JiraKey: s.JiraKey, Title: s.Title})+" : "+a.Reason)
			}
		}
	}
	return p
}

func subjectLabel(s SnapSubject) string {
	if s.JiraKey != "" {
		return s.JiraKey + " " + s.Title
	}
	return s.Title
}
