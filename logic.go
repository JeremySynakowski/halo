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
func rollover(c *Client, now time.Time) bool {
	today := now.Format(dateFmt)
	if c.Daily.Date == today {
		return false
	}
	for _, s := range c.Subjects {
		if s.DailyObjective != "" {
			s.PrevDailyObjective = s.DailyObjective
		}
		s.DailyObjective = ""
	}
	c.Daily = Daily{Date: today, Personal: map[string]*Personal{}, Absent: map[string]bool{}}
	return true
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

// applySync intègre le sprint actif et ses tickets ; renvoie les assignés absents de la liste des membres (MEP-02).
func applySync(c *Client, sprint *Sprint, issues []Issue, now time.Time) []string {
	c.Sprint = sprint
	c.LastSync = now
	c.LastSyncError = ""
	if sprint == nil {
		return nil
	}
	byKey := map[string]*Subject{}
	for _, s := range c.Subjects {
		if s.JiraKey != "" {
			byKey[s.JiraKey] = s
		}
	}
	seen := map[string]bool{}
	base := strings.TrimRight(c.JiraURL, "/")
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
			c.Subjects = append(c.Subjects, s)
		}
		s.JiraURL = base + "/browse/" + is.Key
		s.JiraStatus = is.Status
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
	for _, s := range c.Subjects {
		if s.JiraKey != "" && !seen[s.JiraKey] && s.Status == "actif" {
			s.Status = "hors_sprint"
		}
	}
	known := map[string]bool{}
	for _, m := range c.Members {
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

func teamStats(c *Client) TeamStats {
	t := TeamStats{Counts: map[string]int{}}
	sum := 0
	for _, m := range c.Members {
		if !m.Active || c.Daily.Absent[m.ID] {
			continue
		}
		t.Present++
		if p := c.Daily.Personal[m.ID]; p != nil && validWeather(p.Weather) {
			t.Responses++
			t.Counts[p.Weather]++
			sum += score(p.Weather)
		}
	}
	if t.Responses > 0 {
		avg := math.Round(float64(sum)/float64(t.Responses)*10) / 10
		t.Avg = &avg
	}
	return t
}

func buildPhoto(c *Client, now time.Time, syncWarning string) *Photo {
	today := now.Format(dateFmt)
	p := &Photo{ID: newID(), Date: today, TakenAt: now, ClientName: c.Name,
		LastSync: c.LastSync, SyncWarning: syncWarning, KeyPoints: c.Daily.KeyPoints,
		Team: teamStats(c), Personal: map[string]string{}}
	if c.Sprint != nil {
		p.SprintID, p.SprintName, p.SprintEnd = c.Sprint.ID, c.Sprint.Name, c.Sprint.End
		p.DaysLeft = daysLeft(now, c.Sprint.End)
	} else {
		p.SprintName = "Hors sprint"
	}
	for _, m := range c.Members {
		if per := c.Daily.Personal[m.ID]; per != nil && m.Active && !c.Daily.Absent[m.ID] {
			p.Personal[m.Name] = per.Weather
		}
	}
	for _, s := range c.Subjects {
		if s.Status != "actif" {
			continue
		}
		ss := SnapSubject{ID: s.ID, JiraKey: s.JiraKey, Title: s.Title, Owner: s.Owner, Weather: s.Weather,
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
	for _, ph := range c.Photos {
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
	for _, s := range c.Subjects {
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
