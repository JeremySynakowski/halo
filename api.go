package main

import (
	"context"
	"crypto/pbkdf2"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/csv"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"math"
	"net/http"
	"sort"
	"strings"
	"sync"
	"time"
)

const (
	sessionCookie = "meteo_session"
	sessionIdle   = 8 * time.Hour
	maxFails      = 5
	lockDuration  = 15 * time.Minute
)

type App struct {
	st   *Store
	port int
	quit func()

	authMu    sync.Mutex
	sessions  map[string]time.Time
	fails     int
	lockUntil time.Time
}

func NewApp(st *Store, port int, quit func()) *App {
	return &App{st: st, port: port, quit: quit, sessions: map[string]time.Time{}}
}

func (a *App) Routes() http.Handler {
	mux := http.NewServeMux()
	static, _ := fs.Sub(webFS, "web")
	mux.Handle("GET /", http.FileServerFS(static))

	mux.HandleFunc("GET /api/ping", func(w http.ResponseWriter, r *http.Request) { w.Write([]byte(appSignature)) })
	mux.HandleFunc("GET /api/status", a.status)
	mux.HandleFunc("POST /api/setup", a.setup)
	mux.HandleFunc("POST /api/login", a.login)

	auth := func(pattern string, h http.HandlerFunc) { mux.Handle(pattern, a.requireAuth(h)) }
	auth("POST /api/logout", a.logout)
	auth("POST /api/quit", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, map[string]bool{"ok": true})
		go func() { time.Sleep(200 * time.Millisecond); a.quit() }()
	})
	auth("GET /api/state", a.state)
	auth("POST /api/clients", a.createClient)
	auth("PUT /api/clients/{id}", a.updateClient)
	auth("GET /api/clients/{id}/boards", a.boards)
	auth("POST /api/clients/{id}/activate", a.activateClient)
	auth("POST /api/clients/{id}/archive", a.archiveClient)
	auth("DELETE /api/clients/{id}", a.deleteClient)
	auth("POST /api/sync", a.sync)
	auth("POST /api/subjects", a.createSubject)
	auth("PUT /api/subjects/{id}", a.updateSubject)
	auth("POST /api/subjects/{id}/revise", a.reviseSubject)
	auth("POST /api/subjects/{id}/alerts", a.addAlert)
	auth("POST /api/subjects/{id}/alerts/{aid}/resolve", a.resolveAlert)
	auth("POST /api/subjects/{id}/status", a.setSubjectStatus)
	auth("POST /api/members", a.addMember)
	auth("PUT /api/members/{id}", a.updateMember)
	auth("POST /api/personal", a.setPersonal)
	auth("POST /api/absent", a.setAbsent)
	auth("PUT /api/keypoints", a.setKeyPoints)
	auth("POST /api/photo", a.takePhoto)
	auth("GET /api/photos", a.photos)
	auth("GET /api/export.json", a.exportJSON)
	auth("GET /api/export.csv", a.exportCSV)
	return a.guardHost(mux)
}

// guardHost refuse toute requête qui ne vise pas l'adresse locale (protection contre le DNS rebinding).
func (a *App) guardHost(h http.Handler) http.Handler {
	ok := map[string]bool{
		fmt.Sprintf("127.0.0.1:%d", a.port): true,
		fmt.Sprintf("localhost:%d", a.port): true,
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !ok[r.Host] {
			http.Error(w, "hôte refusé", http.StatusForbidden)
			return
		}
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("Cache-Control", "no-store")
		h.ServeHTTP(w, r)
	})
}

// ---------- utilitaires ----------

func writeJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	_ = json.NewEncoder(w).Encode(v)
}

func fail(w http.ResponseWriter, code int, msg string) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(map[string]string{"error": msg})
}

func readJSON(r *http.Request, v any) error {
	r.Body = http.MaxBytesReader(nil, r.Body, 1<<20)
	if err := json.NewDecoder(r.Body).Decode(v); err != nil {
		return errors.New("requête invalide")
	}
	return nil
}

// withClient exécute f sur le profil client actif, sous verrou, puis enregistre.
func (a *App) withClient(w http.ResponseWriter, f func(c *Client) (any, int, string)) {
	a.st.mu.Lock()
	defer a.st.mu.Unlock()
	c := a.st.client(a.st.D.ActiveClient)
	if c == nil {
		fail(w, 400, "Aucun profil client actif.")
		return
	}
	rollover(c, time.Now())
	res, code, msg := f(c)
	if code != 0 {
		fail(w, code, msg)
		return
	}
	if err := a.st.Save(); err != nil {
		fail(w, 500, "Enregistrement impossible : "+err.Error())
		return
	}
	if res == nil {
		res = map[string]bool{"ok": true}
	}
	writeJSON(w, res)
}

// ---------- authentification ----------

func hashPassword(pw string, salt []byte) string {
	k, _ := pbkdf2.Key(sha256.New, pw, salt, 600000, 32)
	return base64.StdEncoding.EncodeToString(k)
}

func (a *App) status(w http.ResponseWriter, r *http.Request) {
	a.st.mu.Lock()
	setup := a.st.D.PasswordHash == ""
	a.st.mu.Unlock()
	writeJSON(w, map[string]bool{"needsSetup": setup, "authenticated": a.validSession(r)})
}

func (a *App) setup(w http.ResponseWriter, r *http.Request) {
	var in struct{ Password string }
	if err := readJSON(r, &in); err != nil {
		fail(w, 400, err.Error())
		return
	}
	if len(in.Password) < 8 {
		fail(w, 400, "Le mot de passe doit contenir au moins 8 caractères.")
		return
	}
	a.st.mu.Lock()
	if a.st.D.PasswordHash != "" {
		a.st.mu.Unlock()
		fail(w, 400, "Le mot de passe est déjà défini.")
		return
	}
	salt := []byte(newID() + newID())
	a.st.D.PasswordSalt = base64.StdEncoding.EncodeToString(salt)
	a.st.D.PasswordHash = hashPassword(in.Password, salt)
	err := a.st.Save()
	a.st.mu.Unlock()
	if err != nil {
		fail(w, 500, err.Error())
		return
	}
	a.startSession(w)
	writeJSON(w, map[string]bool{"ok": true})
}

func (a *App) login(w http.ResponseWriter, r *http.Request) {
	var in struct{ Password string }
	if err := readJSON(r, &in); err != nil {
		fail(w, 400, err.Error())
		return
	}
	a.authMu.Lock()
	if time.Now().Before(a.lockUntil) {
		left := int(math.Ceil(time.Until(a.lockUntil).Minutes()))
		a.authMu.Unlock()
		fail(w, 429, fmt.Sprintf("Trop de tentatives. Réessayez dans %d min.", left))
		return
	}
	a.authMu.Unlock()

	a.st.mu.Lock()
	salt, _ := base64.StdEncoding.DecodeString(a.st.D.PasswordSalt)
	want := a.st.D.PasswordHash
	a.st.mu.Unlock()
	got := hashPassword(in.Password, salt)

	a.authMu.Lock()
	defer a.authMu.Unlock()
	if want == "" || subtle.ConstantTimeCompare([]byte(got), []byte(want)) != 1 {
		a.fails++
		if a.fails >= maxFails {
			a.fails = 0
			a.lockUntil = time.Now().Add(lockDuration)
		}
		fail(w, 401, "Mot de passe incorrect.")
		return
	}
	a.fails = 0
	a.newSessionLocked(w)
	writeJSON(w, map[string]bool{"ok": true})
}

func (a *App) startSession(w http.ResponseWriter) {
	a.authMu.Lock()
	defer a.authMu.Unlock()
	a.newSessionLocked(w)
}

func (a *App) newSessionLocked(w http.ResponseWriter) {
	tok := newID() + newID() + newID() + newID()
	a.sessions[tok] = time.Now()
	http.SetCookie(w, &http.Cookie{Name: sessionCookie, Value: tok, Path: "/", HttpOnly: true, SameSite: http.SameSiteStrictMode})
}

func (a *App) validSession(r *http.Request) bool {
	ck, err := r.Cookie(sessionCookie)
	if err != nil {
		return false
	}
	a.authMu.Lock()
	defer a.authMu.Unlock()
	last, ok := a.sessions[ck.Value]
	if !ok || time.Since(last) > sessionIdle {
		delete(a.sessions, ck.Value)
		return false
	}
	a.sessions[ck.Value] = time.Now()
	return true
}

func (a *App) requireAuth(h http.HandlerFunc) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !a.validSession(r) {
			fail(w, 401, "Session expirée : reconnectez-vous.")
			return
		}
		h(w, r)
	})
}

func (a *App) logout(w http.ResponseWriter, r *http.Request) {
	if ck, err := r.Cookie(sessionCookie); err == nil {
		a.authMu.Lock()
		delete(a.sessions, ck.Value)
		a.authMu.Unlock()
	}
	writeJSON(w, map[string]bool{"ok": true})
}

// ---------- état ----------

type clientSummary struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	JiraURL     string `json:"jiraUrl"`
	Email       string `json:"email"`
	TokenHint   string `json:"tokenHint"`
	TokenExpiry string `json:"tokenExpiry"`
	BoardID     int    `json:"boardId"`
	BoardName   string `json:"boardName"`
	Archived    bool   `json:"archived"`
}

type photoSummary struct {
	ID         string `json:"id"`
	Date       string `json:"date"`
	SprintID   int    `json:"sprintId"`
	SprintName string `json:"sprintName"`
}

func summarize(c *Client) clientSummary {
	return clientSummary{c.ID, c.Name, c.JiraURL, c.Email, c.TokenHint, c.TokenExpiry, c.BoardID, c.BoardName, c.Archived}
}

func (a *App) state(w http.ResponseWriter, r *http.Request) {
	a.st.mu.Lock()
	defer a.st.mu.Unlock()
	now := time.Now()
	out := map[string]any{
		"today":   now.Format(dateFmt),
		"weekend": isWeekend(now),
	}
	var clients []clientSummary
	for _, c := range a.st.D.Clients {
		clients = append(clients, summarize(c))
	}
	out["clients"] = clients
	c := a.st.client(a.st.D.ActiveClient)
	if c == nil {
		writeJSON(w, out)
		return
	}
	if rollover(c, now) {
		_ = a.st.Save()
	}
	var warnings []string
	if c.TokenExpiry != "" {
		if exp, err := time.ParseInLocation(dateFmt, c.TokenExpiry, now.Location()); err == nil {
			if d := int(exp.Sub(now).Hours() / 24); d <= 14 {
				warnings = append(warnings, fmt.Sprintf("Le jeton d'API Jira expire le %s : pensez à le renouveler.", exp.Format("02/01/2006")))
			}
		}
	}
	if c.LastSyncError != "" {
		warnings = append(warnings, c.LastSyncError)
	}
	var photos []photoSummary
	for _, p := range c.Photos {
		photos = append(photos, photoSummary{p.ID, p.Date, p.SprintID, p.SprintName})
	}
	sort.Slice(photos, func(i, j int) bool { return photos[i].Date > photos[j].Date })
	_, photoToday := a.photoOn(c, now.Format(dateFmt))
	// Météo des sujets à la dernière photo d'un jour précédent, pour signaler les dégradations (MET-04).
	prevWeather := map[string]string{}
	var prev *Photo
	for _, p := range c.Photos {
		if !p.Replaced && p.Date < now.Format(dateFmt) && (prev == nil || p.Date > prev.Date) {
			prev = p
		}
	}
	if prev != nil {
		for _, s := range prev.Subjects {
			prevWeather[s.ID] = s.Weather
		}
	}
	out["active"] = map[string]any{
		"prevWeather": prevWeather,
		"client":      summarize(c),
		"sprint":      c.Sprint,
		"lastSync":    c.LastSync,
		"subjects":    c.Subjects,
		"members":     c.Members,
		"daily":       c.Daily,
		"team":        teamStats(c),
		"photos":      photos,
		"photoToday":  photoToday,
		"warnings":    warnings,
	}
	writeJSON(w, out)
}

func (a *App) photoOn(c *Client, date string) (int, bool) {
	for i, p := range c.Photos {
		if p.Date == date && !p.Replaced {
			return i, true
		}
	}
	return -1, false
}

// ---------- profils client ----------

type clientInput struct {
	Name        string `json:"name"`
	JiraURL     string `json:"jiraUrl"`
	Email       string `json:"email"`
	Token       string `json:"token"`
	TokenExpiry string `json:"tokenExpiry"`
	BoardID     int    `json:"boardId"`
	BoardName   string `json:"boardName"`
}

func tokenHint(t string) string {
	if len(t) <= 4 {
		return "••••"
	}
	return "••••" + t[len(t)-4:]
}

func (a *App) createClient(w http.ResponseWriter, r *http.Request) {
	var in clientInput
	if err := readJSON(r, &in); err != nil {
		fail(w, 400, err.Error())
		return
	}
	in.Name, in.JiraURL, in.Email, in.Token = strings.TrimSpace(in.Name), strings.TrimSpace(in.JiraURL), strings.TrimSpace(in.Email), strings.TrimSpace(in.Token)
	if in.Name == "" || in.JiraURL == "" || in.Email == "" || in.Token == "" {
		fail(w, 400, "Nom du client, URL Jira, adresse email et jeton sont obligatoires.")
		return
	}
	if !strings.HasPrefix(in.JiraURL, "https://") && !strings.HasPrefix(in.JiraURL, "http://127.0.0.1:") {
		fail(w, 400, "L'URL Jira doit commencer par https://")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 20*time.Second)
	defer cancel()
	who, err := newJira(in.JiraURL, in.Email, in.Token).Myself(ctx)
	if err != nil {
		fail(w, 400, "Test de connexion échoué : "+err.Error())
		return
	}
	enc, err := protect(in.Token)
	if err != nil {
		fail(w, 500, "Chiffrement du jeton impossible : "+err.Error())
		return
	}
	c := &Client{ID: newID(), Name: in.Name, JiraURL: strings.TrimRight(in.JiraURL, "/"), Email: in.Email,
		TokenEnc: enc, TokenHint: tokenHint(in.Token), TokenExpiry: in.TokenExpiry}
	a.st.mu.Lock()
	a.st.D.Clients = append(a.st.D.Clients, c)
	a.st.D.ActiveClient = c.ID
	rollover(c, time.Now())
	err = a.st.Save()
	a.st.mu.Unlock()
	if err != nil {
		fail(w, 500, err.Error())
		return
	}
	writeJSON(w, map[string]string{"id": c.ID, "connectedAs": who})
}

func (a *App) credentials(id string) (*JiraClient, error) {
	a.st.mu.Lock()
	defer a.st.mu.Unlock()
	c := a.st.client(id)
	if c == nil {
		return nil, errors.New("Profil client introuvable.")
	}
	if c.Archived || c.TokenEnc == "" {
		return nil, errors.New("Ce profil est archivé : aucun jeton enregistré.")
	}
	tok, err := unprotect(c.TokenEnc)
	if err != nil {
		return nil, errors.New("Jeton illisible (a-t-il été enregistré sous un autre compte Windows ?) : ressaisissez-le.")
	}
	return newJira(c.JiraURL, c.Email, tok), nil
}

func (a *App) boards(w http.ResponseWriter, r *http.Request) {
	j, err := a.credentials(r.PathValue("id"))
	if err != nil {
		fail(w, 400, err.Error())
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
	defer cancel()
	bs, err := j.Boards(ctx)
	if err != nil {
		fail(w, 400, err.Error())
		return
	}
	writeJSON(w, bs)
}

func (a *App) updateClient(w http.ResponseWriter, r *http.Request) {
	var in clientInput
	if err := readJSON(r, &in); err != nil {
		fail(w, 400, err.Error())
		return
	}
	id := r.PathValue("id")
	a.st.mu.Lock()
	c := a.st.client(id)
	if c == nil {
		a.st.mu.Unlock()
		fail(w, 404, "Profil client introuvable.")
		return
	}
	url, email := c.JiraURL, c.Email
	a.st.mu.Unlock()
	if strings.TrimSpace(in.JiraURL) != "" {
		url = strings.TrimRight(strings.TrimSpace(in.JiraURL), "/")
	}
	if strings.TrimSpace(in.Email) != "" {
		email = strings.TrimSpace(in.Email)
	}
	var enc, hint string
	credsChanged := in.Token != "" || url != c.JiraURL || email != c.Email
	if credsChanged {
		tok := strings.TrimSpace(in.Token)
		if tok == "" {
			old, err := a.credentials(id)
			if err != nil {
				fail(w, 400, err.Error())
				return
			}
			tok = old.token
		}
		ctx, cancel := context.WithTimeout(r.Context(), 20*time.Second)
		defer cancel()
		if _, err := newJira(url, email, tok).Myself(ctx); err != nil {
			fail(w, 400, "Nouveaux identifiants refusés, les anciens sont conservés : "+err.Error())
			return
		}
		var err error
		if enc, err = protect(tok); err != nil {
			fail(w, 500, err.Error())
			return
		}
		hint = tokenHint(tok)
	}
	a.st.mu.Lock()
	defer a.st.mu.Unlock()
	if strings.TrimSpace(in.Name) != "" {
		c.Name = strings.TrimSpace(in.Name)
	}
	c.TokenExpiry = in.TokenExpiry
	if in.BoardID != 0 && in.BoardID != c.BoardID {
		c.BoardID, c.BoardName, c.Sprint = in.BoardID, in.BoardName, nil
	}
	if credsChanged {
		c.JiraURL, c.Email, c.TokenEnc, c.TokenHint, c.Archived = url, email, enc, hint, false
		c.LastSyncError = ""
	}
	if err := a.st.Save(); err != nil {
		fail(w, 500, err.Error())
		return
	}
	writeJSON(w, summarize(c))
}

func (a *App) activateClient(w http.ResponseWriter, r *http.Request) {
	a.st.mu.Lock()
	defer a.st.mu.Unlock()
	if a.st.client(r.PathValue("id")) == nil {
		fail(w, 404, "Profil client introuvable.")
		return
	}
	a.st.D.ActiveClient = r.PathValue("id")
	_ = a.st.Save()
	writeJSON(w, map[string]bool{"ok": true})
}

func (a *App) archiveClient(w http.ResponseWriter, r *http.Request) {
	a.st.mu.Lock()
	defer a.st.mu.Unlock()
	c := a.st.client(r.PathValue("id"))
	if c == nil {
		fail(w, 404, "Profil client introuvable.")
		return
	}
	c.Archived, c.TokenEnc, c.TokenHint = true, "", ""
	_ = a.st.Save()
	writeJSON(w, map[string]bool{"ok": true})
}

func (a *App) deleteClient(w http.ResponseWriter, r *http.Request) {
	a.st.mu.Lock()
	defer a.st.mu.Unlock()
	id := r.PathValue("id")
	out := a.st.D.Clients[:0]
	for _, c := range a.st.D.Clients {
		if c.ID != id {
			out = append(out, c)
		}
	}
	a.st.D.Clients = out
	if a.st.D.ActiveClient == id {
		a.st.D.ActiveClient = ""
		if len(out) > 0 {
			a.st.D.ActiveClient = out[0].ID
		}
	}
	_ = a.st.Save()
	writeJSON(w, map[string]bool{"ok": true})
}

// ---------- synchronisation Jira ----------

func (a *App) runSync(ctx context.Context) ([]string, error) {
	a.st.mu.Lock()
	id := a.st.D.ActiveClient
	c := a.st.client(id)
	if c == nil {
		a.st.mu.Unlock()
		return nil, errors.New("Aucun profil client actif.")
	}
	board := c.BoardID
	a.st.mu.Unlock()
	if board == 0 {
		return nil, errors.New("Aucun board Jira choisi pour ce client.")
	}
	j, err := a.credentials(id)
	if err != nil {
		return nil, err
	}
	sprint, err := j.ActiveSprint(ctx, board)
	var issues []Issue
	if err == nil && sprint != nil {
		issues, err = j.SprintIssues(ctx, sprint.ID)
	}
	a.st.mu.Lock()
	defer a.st.mu.Unlock()
	c = a.st.client(id)
	if c == nil {
		return nil, errors.New("Profil client supprimé pendant la synchronisation.")
	}
	if err != nil {
		if errors.Is(ctx.Err(), context.DeadlineExceeded) {
			err = errors.New("Jira n'a pas répondu à temps.")
		}
		c.LastSyncError = "Dernière synchronisation Jira en échec : " + err.Error()
		_ = a.st.Save()
		return nil, err
	}
	missing := applySync(c, sprint, issues, time.Now())
	return missing, a.st.Save()
}

func (a *App) sync(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 60*time.Second)
	defer cancel()
	missing, err := a.runSync(ctx)
	if err != nil {
		fail(w, 400, err.Error())
		return
	}
	writeJSON(w, map[string]any{"ok": true, "missingMembers": missing})
}

// ---------- sujets ----------

func (a *App) createSubject(w http.ResponseWriter, r *http.Request) {
	var in struct{ Title, Objective, TargetDate, Owner, Weather string }
	if err := readJSON(r, &in); err != nil {
		fail(w, 400, err.Error())
		return
	}
	a.withClient(w, func(c *Client) (any, int, string) {
		now := time.Now()
		if strings.TrimSpace(in.Title) == "" || strings.TrimSpace(in.Objective) == "" || in.TargetDate == "" {
			return nil, 400, "Titre, objectif et date cible sont obligatoires."
		}
		if in.TargetDate < now.Format(dateFmt) {
			return nil, 400, "La date cible ne peut pas être antérieure à aujourd'hui."
		}
		if in.Weather == "" {
			in.Weather = "soleil"
		}
		if !validWeather(in.Weather) {
			return nil, 400, "Météo inconnue."
		}
		s := &Subject{ID: newID(), Title: strings.TrimSpace(in.Title), Objective: strings.TrimSpace(in.Objective),
			Owner: strings.TrimSpace(in.Owner), TargetDate: in.TargetDate, InitialTargetDate: in.TargetDate,
			Weather: in.Weather, Status: "actif", CreatedAt: now}
		c.Subjects = append(c.Subjects, s)
		return s, 0, ""
	})
}

func (a *App) updateSubject(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Title, Objective, Owner, Weather, WeatherComment, DailyObjective *string
	}
	if err := readJSON(r, &in); err != nil {
		fail(w, 400, err.Error())
		return
	}
	a.withClient(w, func(c *Client) (any, int, string) {
		s := c.subject(r.PathValue("id"))
		if s == nil {
			return nil, 404, "Sujet introuvable."
		}
		now := time.Now()
		if in.Weather != nil {
			nw := *in.Weather
			if !validWeather(nw) {
				return nil, 400, "Météo inconnue."
			}
			comment := s.WeatherComment
			if in.WeatherComment != nil {
				comment = strings.TrimSpace(*in.WeatherComment)
			}
			if (nw == "brouillard" || nw == "orage") && nw != s.Weather && comment == "" {
				return nil, 400, "Un commentaire est obligatoire pour passer en Brouillard ou en Orage."
			}
			s.record("météo", s.Weather, nw, now)
			// Le commentaire d'un Brouillard ou d'un Orage n'a plus lieu d'être quand la météo s'améliore.
			if nw != s.Weather && in.WeatherComment == nil && (nw == "soleil" || nw == "nuage") {
				s.WeatherComment = ""
			}
			s.Weather = nw
		}
		if in.WeatherComment != nil {
			s.WeatherComment = strings.TrimSpace(*in.WeatherComment)
		}
		if in.Title != nil && strings.TrimSpace(*in.Title) != "" {
			s.record("titre", s.Title, strings.TrimSpace(*in.Title), now)
			s.Title = strings.TrimSpace(*in.Title)
		}
		if in.Objective != nil {
			s.record("objectif", s.Objective, strings.TrimSpace(*in.Objective), now)
			s.Objective = strings.TrimSpace(*in.Objective)
		}
		if in.Owner != nil {
			s.record("responsable", s.Owner, strings.TrimSpace(*in.Owner), now)
			s.Owner = strings.TrimSpace(*in.Owner)
		}
		if in.DailyObjective != nil {
			s.DailyObjective = strings.TrimSpace(*in.DailyObjective)
		}
		return s, 0, ""
	})
}

func (a *App) reviseSubject(w http.ResponseWriter, r *http.Request) {
	var in struct{ Date, Reason, RequestedBy string }
	if err := readJSON(r, &in); err != nil {
		fail(w, 400, err.Error())
		return
	}
	a.withClient(w, func(c *Client) (any, int, string) {
		s := c.subject(r.PathValue("id"))
		if s == nil {
			return nil, 404, "Sujet introuvable."
		}
		if in.Date == "" || strings.TrimSpace(in.Reason) == "" {
			return nil, 400, "La nouvelle date et la justification sont obligatoires."
		}
		if in.Date == s.TargetDate {
			return nil, 400, "La nouvelle date est identique à la date actuelle."
		}
		now := time.Now()
		s.Revisions = append(s.Revisions, Revision{At: now, From: s.TargetDate, To: in.Date,
			Reason: strings.TrimSpace(in.Reason), RequestedBy: strings.TrimSpace(in.RequestedBy)})
		s.record("date cible", s.TargetDate, in.Date, now)
		if s.InitialTargetDate == "" {
			s.InitialTargetDate = s.TargetDate
		}
		s.TargetDate = in.Date
		return s, 0, ""
	})
}

func (a *App) addAlert(w http.ResponseWriter, r *http.Request) {
	var in struct{ Reason, RaisedBy string }
	if err := readJSON(r, &in); err != nil {
		fail(w, 400, err.Error())
		return
	}
	a.withClient(w, func(c *Client) (any, int, string) {
		s := c.subject(r.PathValue("id"))
		if s == nil {
			return nil, 404, "Sujet introuvable."
		}
		if strings.TrimSpace(in.Reason) == "" || strings.TrimSpace(in.RaisedBy) == "" {
			return nil, 400, "Le motif et le nom de la personne qui remonte l'alerte sont obligatoires."
		}
		s.Alerts = append(s.Alerts, &Alert{ID: newID(), Reason: strings.TrimSpace(in.Reason),
			RaisedBy: strings.TrimSpace(in.RaisedBy), CreatedAt: time.Now()})
		return s, 0, ""
	})
}

func (a *App) resolveAlert(w http.ResponseWriter, r *http.Request) {
	var in struct{ Comment string }
	if err := readJSON(r, &in); err != nil {
		fail(w, 400, err.Error())
		return
	}
	a.withClient(w, func(c *Client) (any, int, string) {
		s := c.subject(r.PathValue("id"))
		if s == nil {
			return nil, 404, "Sujet introuvable."
		}
		for _, al := range s.Alerts {
			if al.ID == r.PathValue("aid") && al.ResolvedAt == nil {
				now := time.Now()
				al.ResolvedAt, al.Resolution = &now, strings.TrimSpace(in.Comment)
				return s, 0, ""
			}
		}
		return nil, 404, "Alerte introuvable ou déjà résolue."
	})
}

func (a *App) setSubjectStatus(w http.ResponseWriter, r *http.Request) {
	var in struct{ Status string }
	if err := readJSON(r, &in); err != nil {
		fail(w, 400, err.Error())
		return
	}
	a.withClient(w, func(c *Client) (any, int, string) {
		s := c.subject(r.PathValue("id"))
		if s == nil {
			return nil, 404, "Sujet introuvable."
		}
		switch in.Status {
		case "termine", "archive", "actif":
		default:
			return nil, 400, "Statut inconnu."
		}
		s.record("statut", s.Status, in.Status, time.Now())
		s.Status = in.Status
		return s, 0, ""
	})
}

// ---------- membres et météo personnelle ----------

func (a *App) addMember(w http.ResponseWriter, r *http.Request) {
	var in struct{ Name string }
	if err := readJSON(r, &in); err != nil {
		fail(w, 400, err.Error())
		return
	}
	a.withClient(w, func(c *Client) (any, int, string) {
		name := strings.TrimSpace(in.Name)
		if name == "" {
			return nil, 400, "Le nom est obligatoire."
		}
		for _, m := range c.Members {
			if strings.EqualFold(m.Name, name) {
				return nil, 400, "Ce membre existe déjà."
			}
		}
		m := &Member{ID: newID(), Name: name, Active: true}
		c.Members = append(c.Members, m)
		return m, 0, ""
	})
}

func (a *App) updateMember(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Name   *string
		Active *bool
	}
	if err := readJSON(r, &in); err != nil {
		fail(w, 400, err.Error())
		return
	}
	a.withClient(w, func(c *Client) (any, int, string) {
		m := c.member(r.PathValue("id"))
		if m == nil {
			return nil, 404, "Membre introuvable."
		}
		if in.Name != nil && strings.TrimSpace(*in.Name) != "" {
			m.Name = strings.TrimSpace(*in.Name)
		}
		if in.Active != nil {
			m.Active = *in.Active
		}
		return m, 0, ""
	})
}

func (a *App) setPersonal(w http.ResponseWriter, r *http.Request) {
	var in struct {
		MemberID, Weather, Comment string
		NeedHelp, BySM             bool
	}
	if err := readJSON(r, &in); err != nil {
		fail(w, 400, err.Error())
		return
	}
	a.withClient(w, func(c *Client) (any, int, string) {
		m := c.member(in.MemberID)
		if m == nil || !m.Active {
			return nil, 404, "Membre introuvable."
		}
		if !validWeather(in.Weather) {
			return nil, 400, "Météo inconnue."
		}
		c.Daily.Personal[m.ID] = &Personal{Weather: in.Weather, Comment: strings.TrimSpace(in.Comment),
			NeedHelp: in.NeedHelp && in.Weather == "orage", BySM: in.BySM, At: time.Now()}
		delete(c.Daily.Absent, m.ID)
		return nil, 0, ""
	})
}

func (a *App) setAbsent(w http.ResponseWriter, r *http.Request) {
	var in struct {
		MemberID string
		Absent   bool
	}
	if err := readJSON(r, &in); err != nil {
		fail(w, 400, err.Error())
		return
	}
	a.withClient(w, func(c *Client) (any, int, string) {
		if c.member(in.MemberID) == nil {
			return nil, 404, "Membre introuvable."
		}
		if in.Absent {
			c.Daily.Absent[in.MemberID] = true
			delete(c.Daily.Personal, in.MemberID)
		} else {
			delete(c.Daily.Absent, in.MemberID)
		}
		return nil, 0, ""
	})
}

func (a *App) setKeyPoints(w http.ResponseWriter, r *http.Request) {
	var in struct{ Text string }
	if err := readJSON(r, &in); err != nil {
		fail(w, 400, err.Error())
		return
	}
	a.withClient(w, func(c *Client) (any, int, string) {
		c.Daily.KeyPoints = in.Text
		return nil, 0, ""
	})
}

// ---------- photo du jour ----------

func (a *App) takePhoto(w http.ResponseWriter, r *http.Request) {
	var in struct{ Replace bool }
	if err := readJSON(r, &in); err != nil {
		fail(w, 400, err.Error())
		return
	}
	now := time.Now()
	if isWeekend(now) {
		fail(w, 400, "Les photos se prennent du lundi au vendredi.")
		return
	}
	a.st.mu.Lock()
	c := a.st.client(a.st.D.ActiveClient)
	if c == nil {
		a.st.mu.Unlock()
		fail(w, 400, "Aucun profil client actif.")
		return
	}
	if _, exists := a.photoOn(c, now.Format(dateFmt)); exists && !in.Replace {
		a.st.mu.Unlock()
		fail(w, 409, "Une photo du jour existe déjà pour aujourd'hui.")
		return
	}
	hasBoard := c.BoardID != 0 && !c.Archived
	a.st.mu.Unlock()

	// Synchronisation Jira préalable, limitée à 10 secondes (PHO-14).
	warning := ""
	if hasBoard {
		ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
		if _, err := a.runSync(ctx); err != nil {
			warning = "Synchronisation Jira impossible au moment de la photo"
		}
		cancel()
	}

	a.withClient(w, func(c *Client) (any, int, string) {
		if i, exists := a.photoOn(c, now.Format(dateFmt)); exists {
			c.Photos[i].Replaced = true
		}
		if warning != "" && !c.LastSync.IsZero() {
			warning += " : données Jira du " + c.LastSync.Format("02/01/2006 à 15:04") + "."
		} else if warning != "" {
			warning += "."
		}
		p := buildPhoto(c, now, warning)
		c.Photos = append(c.Photos, p)
		return p, 0, ""
	})
}

func (a *App) photos(w http.ResponseWriter, r *http.Request) {
	a.st.mu.Lock()
	defer a.st.mu.Unlock()
	c := a.st.client(a.st.D.ActiveClient)
	if c == nil {
		writeJSON(w, []any{})
		return
	}
	id := r.URL.Query().Get("id")
	var out []*Photo
	for _, p := range c.Photos {
		if p.Replaced {
			continue
		}
		if id != "" && p.ID != id {
			continue
		}
		out = append(out, p)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Date < out[j].Date })
	writeJSON(w, out)
}

// ---------- export (sauvegarde du Scrum Master) ----------

func (a *App) exportJSON(w http.ResponseWriter, r *http.Request) {
	a.st.mu.Lock()
	defer a.st.mu.Unlock()
	c := a.st.client(a.st.D.ActiveClient)
	if c == nil {
		fail(w, 400, "Aucun profil client actif.")
		return
	}
	cp := *c
	cp.TokenEnc, cp.TokenHint = "", ""
	w.Header().Set("Content-Disposition", `attachment; filename="meteo-equipe-historique.json"`)
	writeJSON(w, cp)
}

func (a *App) exportCSV(w http.ResponseWriter, r *http.Request) {
	a.st.mu.Lock()
	defer a.st.mu.Unlock()
	c := a.st.client(a.st.D.ActiveClient)
	if c == nil {
		fail(w, 400, "Aucun profil client actif.")
		return
	}
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="meteo-equipe-historique.csv"`)
	w.Write([]byte("\xEF\xBB\xBF"))
	cw := csv.NewWriter(w)
	cw.Comma = ';'
	cw.Write([]string{"date", "sprint", "type", "nom", "cle_jira", "meteo", "objectif_du_jour", "date_cible", "date_cible_initiale", "revisions", "alertes_ouvertes"})
	for _, p := range c.Photos {
		if p.Replaced {
			continue
		}
		for _, s := range p.Subjects {
			cw.Write([]string{p.Date, p.SprintName, "sujet", s.Title, s.JiraKey, s.Weather, s.DailyObjective, s.TargetDate,
				s.InitialTargetDate, fmt.Sprint(s.RevisionCount), strings.Join(s.OpenAlerts, " | ")})
		}
		for name, wthr := range p.Personal {
			cw.Write([]string{p.Date, p.SprintName, "membre", name, "", wthr, "", "", "", "", ""})
		}
		if p.Team.Avg != nil {
			cw.Write([]string{p.Date, p.SprintName, "equipe", "moyenne", "", fmt.Sprintf("%.1f", *p.Team.Avg), "", "", "", "", ""})
		}
	}
	cw.Flush()
}
