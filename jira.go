package main

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

type JiraClient struct {
	base  string
	email string
	token string
	http  *http.Client
}

func newJira(base, email, token string) *JiraClient {
	return &JiraClient{
		base:  strings.TrimRight(strings.TrimSpace(base), "/"),
		email: strings.TrimSpace(email),
		token: strings.TrimSpace(token),
		http:  &http.Client{Timeout: 20 * time.Second},
	}
}

// JiraError porte un message destiné au Scrum Master.
type JiraError struct {
	Status int
	Msg    string
}

func (e *JiraError) Error() string { return e.Msg }

func (j *JiraClient) get(ctx context.Context, path string, out any) error {
	for attempt := 0; attempt < 2; attempt++ {
		req, err := http.NewRequestWithContext(ctx, "GET", j.base+path, nil)
		if err != nil {
			return &JiraError{Msg: "URL Jira invalide : " + err.Error()}
		}
		req.SetBasicAuth(j.email, j.token)
		req.Header.Set("Accept", "application/json")
		resp, err := j.http.Do(req)
		if err != nil {
			return &JiraError{Msg: "Jira est injoignable (" + err.Error() + "). Vérifiez l'URL et votre accès réseau ou VPN."}
		}
		if resp.StatusCode == http.StatusTooManyRequests && attempt == 0 {
			resp.Body.Close()
			wait, _ := strconv.Atoi(resp.Header.Get("Retry-After"))
			if wait <= 0 || wait > 10 {
				wait = 5
			}
			select {
			case <-time.After(time.Duration(wait) * time.Second):
				continue
			case <-ctx.Done():
				return &JiraError{Msg: "Jira limite le nombre de requêtes ; réessayez dans quelques instants."}
			}
		}
		defer resp.Body.Close()
		switch {
		case resp.StatusCode == 401:
			return &JiraError{Status: 401, Msg: "Identifiants Jira refusés : l'adresse email ou le jeton d'API est invalide ou expiré."}
		case resp.StatusCode == 403:
			return &JiraError{Status: 403, Msg: "Jira refuse l'accès (403). Cause probable : politique de l'organisation (adresse IP non autorisée, jetons d'API désactivés) ou droits insuffisants sur le board. À vérifier avec l'administrateur Atlassian."}
		case resp.StatusCode == 404:
			return &JiraError{Status: 404, Msg: "Ressource Jira introuvable (404). Vérifiez l'URL de l'instance et le board."}
		case resp.StatusCode == 429:
			return &JiraError{Status: 429, Msg: "Jira limite le nombre de requêtes ; réessayez dans quelques instants."}
		case resp.StatusCode >= 300:
			return &JiraError{Status: resp.StatusCode, Msg: fmt.Sprintf("Erreur Jira (HTTP %d).", resp.StatusCode)}
		}
		if err := json.NewDecoder(resp.Body).Decode(out); err != nil {
			return &JiraError{Msg: "Réponse Jira illisible. L'URL pointe-t-elle bien vers une instance Jira ?"}
		}
		return nil
	}
	return &JiraError{Msg: "Jira limite le nombre de requêtes ; réessayez dans quelques instants."}
}

func (j *JiraClient) Myself(ctx context.Context) (string, error) {
	var me struct {
		DisplayName string `json:"displayName"`
	}
	if err := j.get(ctx, "/rest/api/2/myself", &me); err != nil {
		return "", err
	}
	return me.DisplayName, nil
}

type Board struct {
	ID   int    `json:"id"`
	Name string `json:"name"`
}

func (j *JiraClient) Boards(ctx context.Context) ([]Board, error) {
	var all []Board
	for start := 0; start < 1000; {
		var page struct {
			Values []Board `json:"values"`
			IsLast bool    `json:"isLast"`
		}
		if err := j.get(ctx, "/rest/agile/1.0/board?type=scrum&maxResults=50&startAt="+strconv.Itoa(start), &page); err != nil {
			return nil, err
		}
		all = append(all, page.Values...)
		if page.IsLast || len(page.Values) == 0 {
			break
		}
		start += len(page.Values)
	}
	return all, nil
}

type jiraSprint struct {
	ID        int    `json:"id"`
	Name      string `json:"name"`
	State     string `json:"state"`
	StartDate string `json:"startDate"`
	EndDate   string `json:"endDate"`
}

func (v jiraSprint) toSprint() *Sprint {
	return &Sprint{ID: v.ID, Name: v.Name, State: v.State, Start: dateOnly(v.StartDate), End: dateOnly(v.EndDate)}
}

func (j *JiraClient) ActiveSprint(ctx context.Context, board int) (*Sprint, error) {
	var page struct {
		Values []jiraSprint `json:"values"`
	}
	if err := j.get(ctx, fmt.Sprintf("/rest/agile/1.0/board/%d/sprint?state=active", board), &page); err != nil {
		return nil, err
	}
	if len(page.Values) == 0 {
		return nil, nil
	}
	return page.Values[0].toSprint(), nil
}

func (j *JiraClient) Sprint(ctx context.Context, id int) (*Sprint, error) {
	var v jiraSprint
	if err := j.get(ctx, fmt.Sprintf("/rest/agile/1.0/sprint/%d", id), &v); err != nil {
		return nil, err
	}
	return v.toSprint(), nil
}

// Sprints renvoie les sprints actifs et à venir du board, puis les 10 derniers sprints terminés.
func (j *JiraClient) Sprints(ctx context.Context, board int) ([]*Sprint, error) {
	var all []*Sprint
	for start := 0; start < 1000; {
		var page struct {
			Values []jiraSprint `json:"values"`
			IsLast bool         `json:"isLast"`
		}
		path := fmt.Sprintf("/rest/agile/1.0/board/%d/sprint?state=active,future,closed&maxResults=50&startAt=%d", board, start)
		if err := j.get(ctx, path, &page); err != nil {
			return nil, err
		}
		for _, v := range page.Values {
			all = append(all, v.toSprint())
		}
		if page.IsLast || len(page.Values) == 0 {
			break
		}
		start += len(page.Values)
	}
	var open, closed []*Sprint
	for _, s := range all {
		if s.State == "closed" {
			closed = append(closed, s)
		} else {
			open = append(open, s)
		}
	}
	for i, k := 0, len(closed)-1; i < k; i, k = i+1, k-1 {
		closed[i], closed[k] = closed[k], closed[i]
	}
	if len(closed) > 10 {
		closed = closed[:10]
	}
	return append(open, closed...), nil
}

type Issue struct {
	Key      string
	Type     string
	Summary  string
	Status   string
	Done     bool
	Assignee string
	DueDate  string
}

func (j *JiraClient) SprintIssues(ctx context.Context, sprint int) ([]Issue, error) {
	var out []Issue
	for start := 0; start < 2000; {
		var page struct {
			Total  int `json:"total"`
			Issues []struct {
				Key    string `json:"key"`
				Fields struct {
					Summary   string `json:"summary"`
					IssueType struct {
						Name string `json:"name"`
					} `json:"issuetype"`
					DueDate string `json:"duedate"`
					Status  struct {
						Name           string `json:"name"`
						StatusCategory struct {
							Key string `json:"key"`
						} `json:"statusCategory"`
					} `json:"status"`
					Assignee *struct {
						DisplayName string `json:"displayName"`
					} `json:"assignee"`
				} `json:"fields"`
			} `json:"issues"`
		}
		q := url.Values{}
		q.Set("fields", "summary,status,assignee,duedate,issuetype")
		q.Set("maxResults", "100")
		q.Set("startAt", strconv.Itoa(start))
		if err := j.get(ctx, fmt.Sprintf("/rest/agile/1.0/sprint/%d/issue?%s", sprint, q.Encode()), &page); err != nil {
			return nil, err
		}
		for _, is := range page.Issues {
			it := Issue{Key: is.Key, Type: is.Fields.IssueType.Name, Summary: is.Fields.Summary, Status: is.Fields.Status.Name,
				Done: is.Fields.Status.StatusCategory.Key == "done", DueDate: is.Fields.DueDate}
			if is.Fields.Assignee != nil {
				it.Assignee = is.Fields.Assignee.DisplayName
			}
			out = append(out, it)
		}
		start += len(page.Issues)
		if len(page.Issues) == 0 || start >= page.Total {
			break
		}
	}
	return out, nil
}

func dateOnly(s string) string {
	if len(s) >= 10 {
		return s[:10]
	}
	return s
}
