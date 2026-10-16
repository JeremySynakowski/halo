package main

import (
	"embed"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"time"
)

//go:embed web
var webFS embed.FS

const (
	appSignature = "meteo-equipe"
	defaultPort  = 8787
)

func main() {
	dataDir := resolveDataDir()
	if err := os.MkdirAll(dataDir, 0700); err != nil {
		fatal("Impossible de créer le dossier de données : " + err.Error())
	}
	if f, err := os.OpenFile(filepath.Join(dataDir, "journal.log"), os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0600); err == nil {
		log.SetOutput(io.MultiWriter(f, os.Stderr))
	}

	instanceFile := filepath.Join(dataDir, "instance.json")
	if url, ok := runningInstance(instanceFile); ok {
		log.Printf("instance déjà lancée sur %s : ouverture d'un nouvel onglet", url)
		openBrowser(url)
		return
	}

	st, err := LoadStore(filepath.Join(dataDir, "donnees.json"))
	if err != nil {
		fatal("Données illisibles : " + err.Error())
	}

	ln, err := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", defaultPort))
	if err != nil {
		ln, err = net.Listen("tcp", "127.0.0.1:0")
		if err != nil {
			fatal("Impossible d'ouvrir un port local : " + err.Error())
		}
	}
	port := ln.Addr().(*net.TCPAddr).Port
	url := fmt.Sprintf("http://127.0.0.1:%d/", port)

	b, _ := json.Marshal(map[string]any{"port": port, "pid": os.Getpid()})
	_ = os.WriteFile(instanceFile, b, 0600)

	app := NewApp(st, port, func() {
		_ = os.Remove(instanceFile)
		log.Print("arrêt demandé par le Scrum Master")
		os.Exit(0)
	})
	go app.autoSync()
	log.Printf("Météo équipe démarré sur %s (données : %s)", url, dataDir)
	if os.Getenv("METEO_NO_BROWSER") == "" {
		go func() {
			time.Sleep(300 * time.Millisecond)
			openBrowser(url)
		}()
	}
	srv := &http.Server{Handler: app.Routes(), ReadHeaderTimeout: 10 * time.Second}
	log.Fatal(srv.Serve(ln))
}

// Le dossier de données est placé à côté de l'exécutable, pour pouvoir tout copier d'un bloc.
func resolveDataDir() string {
	if d := os.Getenv("METEO_DATA_DIR"); d != "" {
		return d
	}
	exe, err := os.Executable()
	if err != nil {
		return "meteo-equipe-donnees"
	}
	return filepath.Join(filepath.Dir(exe), "meteo-equipe-donnees")
}

func runningInstance(instanceFile string) (string, bool) {
	b, err := os.ReadFile(instanceFile)
	if err != nil {
		return "", false
	}
	var inst struct {
		Port int `json:"port"`
	}
	if json.Unmarshal(b, &inst) != nil || inst.Port == 0 {
		return "", false
	}
	url := fmt.Sprintf("http://127.0.0.1:%d/", inst.Port)
	c := http.Client{Timeout: time.Second}
	resp, err := c.Get(url + "api/ping")
	if err != nil {
		return "", false
	}
	defer resp.Body.Close()
	body, _ := io.ReadAll(resp.Body)
	return url, strings.Contains(string(body), appSignature)
}

func openBrowser(url string) {
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "windows":
		cmd = exec.Command("rundll32", "url.dll,FileProtocolHandler", url)
	case "darwin":
		cmd = exec.Command("open", url)
	default:
		// Sous WSL, le navigateur par défaut de Windows est ouvert via l'explorateur.
		if v, _ := os.ReadFile("/proc/version"); strings.Contains(strings.ToLower(string(v)), "microsoft") {
			cmd = exec.Command("explorer.exe", url)
		} else {
			cmd = exec.Command("xdg-open", url)
		}
	}
	if err := cmd.Start(); err != nil {
		log.Printf("ouverture du navigateur impossible (%v) : ouvrez %s", err, url)
	}
}

func fatal(msg string) {
	log.Print(msg)
	os.Exit(1)
}
