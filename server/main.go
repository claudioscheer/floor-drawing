// Command server serves the optional same-origin Forma account API.
package main

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	_ "embed"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"google.golang.org/api/idtoken"
)

//go:embed schema.sql
var schema string

type account struct {
	ID    string `json:"id"`
	Email string `json:"email"`
}
type api struct {
	db             *pgxpool.Pool
	origin, client string
	secure         bool
	verify         func(context.Context, string, string) (*idtoken.Payload, error)
}

func main() {
	origin := os.Getenv("FORMA_ORIGIN")
	u, err := url.Parse(origin)
	if err != nil || u.Host == "" || u.User != nil || u.Scheme+"://"+u.Host != origin || (u.Scheme != "https" && !(u.Scheme == "http" && (u.Hostname() == "localhost" || u.Hostname() == "127.0.0.1"))) {
		log.Fatal("Set FORMA_ORIGIN to the HTTPS app origin (HTTP allowed on localhost)")
	}
	client := os.Getenv("GOOGLE_CLIENT_ID")
	if !strings.HasSuffix(client, ".apps.googleusercontent.com") || os.Getenv("DATABASE_URL") == "" {
		log.Fatal("Set GOOGLE_CLIENT_ID and DATABASE_URL")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	db, err := pgxpool.New(ctx, os.Getenv("DATABASE_URL"))
	if err != nil {
		log.Fatal("Invalid database configuration")
	}
	defer db.Close()
	if _, err = db.Exec(ctx, schema); err != nil {
		log.Fatal("Cannot initialize the Forma database")
	}
	app := &api{db, origin, client, u.Scheme == "https", idtoken.Validate}
	addr := os.Getenv("FORMA_ADDR")
	if addr == "" {
		addr = "127.0.0.1:8080"
	}
	server := http.Server{Addr: addr, Handler: app.routes(), ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 25 * time.Second, WriteTimeout: 30 * time.Second, IdleTimeout: 60 * time.Second}
	log.Printf("Forma API listening at %s", addr)
	log.Fatal(server.ListenAndServe())
}
func random() string {
	var b [32]byte
	rand.Read(b[:])
	return base64.RawURLEncoding.EncodeToString(b[:])
}
func (a *api) cookie(w http.ResponseWriter, name, value string, age int) {
	http.SetCookie(w, &http.Cookie{Name: name, Value: value, Path: "/api/", HttpOnly: true, Secure: a.secure, SameSite: http.SameSiteStrictMode, MaxAge: age})
}
func digest(v string) []byte { sum := sha256.Sum256([]byte(v)); return sum[:] }
func jsonResponse(w http.ResponseWriter, status int, v any) {
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}
func readJSON(w http.ResponseWriter, r *http.Request, to any, max int64) bool {
	d := json.NewDecoder(http.MaxBytesReader(w, r.Body, max))
	d.DisallowUnknownFields()
	if d.Decode(to) != nil || d.Decode(new(json.RawMessage)) != io.EOF {
		w.WriteHeader(400)
		return false
	}
	return true
}
func (a *api) routes() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/session", func(w http.ResponseWriter, r *http.Request) {
		u, err := a.current(r)
		if err != nil {
			w.WriteHeader(503)
			return
		}
		jsonResponse(w, 200, map[string]any{"clientId": a.client, "account": u})
	})
	mux.HandleFunc("POST /api/challenge", func(w http.ResponseWriter, r *http.Request) {
		nonce := random()
		a.cookie(w, "forma_nonce", nonce, 600)
		jsonResponse(w, 200, map[string]string{"nonce": nonce})
	})
	mux.HandleFunc("POST /api/login", a.login)
	mux.HandleFunc("POST /api/logout", a.private(func(w http.ResponseWriter, r *http.Request, u account) {
		if err := a.revoke(r); err != nil {
			w.WriteHeader(503)
			return
		}
		a.cookie(w, "forma_session", "", -1)
		w.WriteHeader(204)
	}))
	mux.HandleFunc("GET /api/projects", a.private(a.list))
	mux.HandleFunc("PUT /api/projects/{id}", a.private(a.save))
	mux.HandleFunc("GET /api/projects/{id}/versions", a.private(a.versions))
	mux.HandleFunc("GET /api/projects/{id}/versions/{number}", a.private(a.version))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		origin := r.Header.Get("Origin")
		allowed := origin == a.origin || (a.origin == "http://localhost:8765" && origin == "http://127.0.0.1:8765")
		if r.Method != "GET" && (!allowed || r.Header.Get("Content-Type") != "application/json") {
			w.WriteHeader(403)
			return
		}
		mux.ServeHTTP(w, r)
	})
}
func (a *api) current(r *http.Request) (*account, error) {
	c, err := r.Cookie("forma_session")
	if err != nil {
		return nil, nil
	}
	var u account
	err = a.db.QueryRow(r.Context(), `SELECT a.id,a.email FROM accounts a JOIN sessions s ON a.id=s.owner WHERE digest=$1 AND expires_at>now()`, digest(c.Value)).Scan(&u.ID, &u.Email)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	return &u, err
}
func (a *api) revoke(r *http.Request) error {
	if c, err := r.Cookie("forma_session"); err == nil {
		_, err = a.db.Exec(r.Context(), "DELETE FROM sessions WHERE digest=$1", digest(c.Value))
		return err
	}
	return nil
}
func (a *api) private(handle func(http.ResponseWriter, *http.Request, account)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		u, err := a.current(r)
		if err != nil {
			w.WriteHeader(503)
			return
		}
		if u == nil {
			w.WriteHeader(401)
			return
		}
		if r.Header.Get("X-Forma-Account") != u.ID {
			w.WriteHeader(403)
			return
		}
		handle(w, r, *u)
	}
}
func (a *api) login(w http.ResponseWriter, r *http.Request) {
	challenge, err := r.Cookie("forma_nonce")
	if err != nil || challenge.Value == "" {
		w.WriteHeader(401)
		return
	}
	var body struct {
		Credential string `json:"credential"`
	}
	if !readJSON(w, r, &body, 16384) {
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()
	p, err := a.verify(ctx, body.Credential, a.client)
	if err != nil || p == nil || p.Subject == "" || p.Audience != a.client || p.Expires <= time.Now().Unix() || (p.Issuer != "accounts.google.com" && p.Issuer != "https://accounts.google.com") || p.Claims["nonce"] != challenge.Value {
		w.WriteHeader(401)
		return
	}
	email, _ := p.Claims["email"].(string)
	if email == "" || p.Claims["email_verified"] != true {
		w.WriteHeader(401)
		return
	}
	var u account
	err = a.db.QueryRow(ctx, `INSERT INTO accounts(subject,email) VALUES($1,$2) ON CONFLICT(subject) DO UPDATE SET email=excluded.email RETURNING id,email`, p.Subject, email).Scan(&u.ID, &u.Email)
	if err != nil || a.revoke(r) != nil {
		w.WriteHeader(503)
		return
	}
	session := random()
	_, err = a.db.Exec(ctx, `INSERT INTO sessions(digest,owner,expires_at) VALUES($1,$2,now()+interval '7 days')`, digest(session), u.ID)
	if err != nil {
		w.WriteHeader(503)
		return
	}
	_, _ = a.db.Exec(ctx, `DELETE FROM sessions WHERE expires_at<=now()`)
	a.cookie(w, "forma_nonce", "", -1)
	a.cookie(w, "forma_session", session, 7*86400)
	jsonResponse(w, 200, u)
}

type revision struct {
	Project  json.RawMessage `json:"project"`
	Number   int64           `json:"revision"`
	Mutation string          `json:"mutation"`
}

func (a *api) list(w http.ResponseWriter, r *http.Request, u account) {
	rows, err := a.db.Query(r.Context(), `SELECT DISTINCT ON(project_id) document, revision, mutation FROM project_versions WHERE owner=$1 ORDER BY project_id, revision DESC`, u.ID)
	if err != nil {
		w.WriteHeader(503)
		return
	}
	defer rows.Close()
	result, err := pgx.CollectRows(rows, pgx.RowToStructByPos[revision])
	if err != nil {
		w.WriteHeader(503)
		return
	}
	jsonResponse(w, 200, result)
}

var validKey = regexp.MustCompile("^[a-zA-Z0-9_-]{1,128}$")

func (a *api) save(w http.ResponseWriter, r *http.Request, u account) {
	var edit struct {
		Base     int64           `json:"base"`
		Mutation string          `json:"mutation"`
		Project  json.RawMessage `json:"project"`
	}
	if !readJSON(w, r, &edit, 8<<20) {
		return
	}
	id := r.PathValue("id")
	var doc struct {
		ID, Name, Status string
		Floors           []struct {
			ID, Name               string
			Rooms, Openings, Items []json.RawMessage
		}
	}
	if !validKey.MatchString(id) || !validKey.MatchString(edit.Mutation) || edit.Base < 0 || json.Unmarshal(edit.Project, &doc) != nil || doc.ID != id || doc.Name == "" || len(doc.Floors) == 0 || (doc.Status != "active" && doc.Status != "trash" && doc.Status != "archived") {
		w.WriteHeader(400)
		return
	}
	for _, floor := range doc.Floors {
		if !validKey.MatchString(floor.ID) || floor.Name == "" || floor.Items == nil || floor.Openings == nil || floor.Rooms == nil {
			w.WriteHeader(400)
			return
		}
	}
	ctx := r.Context()
	// Only the next revision can be inserted. Concurrent writers cannot update
	// or replace an existing revision, including on the very first save.
	tag, err := a.db.Exec(ctx, `INSERT INTO project_versions(owner,project_id,revision,mutation,document)
 SELECT $1,$2,$3::bigint+1,$4,$5 WHERE $3::bigint=COALESCE((SELECT max(revision) FROM project_versions WHERE owner=$1 AND project_id=$2),0)
 ON CONFLICT DO NOTHING`, u.ID, id, edit.Base, edit.Mutation, edit.Project)
	if err != nil {
		w.WriteHeader(503)
		return
	}
	if tag.RowsAffected() == 1 {
		jsonResponse(w, 200, map[string]int64{"revision": edit.Base + 1})
		return
	}
	var latest revision
	err = a.db.QueryRow(ctx, `SELECT document,revision,mutation FROM project_versions WHERE owner=$1 AND project_id=$2 ORDER BY revision DESC LIMIT 1`, u.ID, id).Scan(&latest.Project, &latest.Number, &latest.Mutation)
	if errors.Is(err, pgx.ErrNoRows) {
		w.WriteHeader(400)
		return
	}
	if err != nil {
		w.WriteHeader(503)
		return
	}
	if latest.Mutation == edit.Mutation {
		jsonResponse(w, 200, map[string]int64{"revision": latest.Number})
		return
	}
	jsonResponse(w, 409, latest)
}

// Return metadata only. Fetch an individual document when restoring a copy.
func (a *api) versions(w http.ResponseWriter, r *http.Request, u account) {
	before, err := strconv.ParseInt(r.URL.Query().Get("before"), 10, 64)
	if r.URL.Query().Has("before") && (err != nil || before < 1) {
		w.WriteHeader(400)
		return
	}
	rows, err := a.db.Query(r.Context(), `SELECT revision,saved_at,document->>'name' FROM project_versions
 WHERE owner=$1 AND project_id=$2 AND ($3::bigint=0 OR revision<$3)
 ORDER BY revision DESC LIMIT 25`, u.ID, r.PathValue("id"), before)
	if err != nil {
		w.WriteHeader(503)
		return
	}
	defer rows.Close()
	type entry struct {
		Number int64     `json:"revision"`
		Saved  time.Time `json:"saved"`
		Name   string    `json:"name"`
	}
	result, err := pgx.CollectRows(rows, pgx.RowToStructByPos[entry])
	if err != nil {
		w.WriteHeader(503)
		return
	}
	jsonResponse(w, 200, result)
}
func (a *api) version(w http.ResponseWriter, r *http.Request, u account) {
	n, err := strconv.ParseInt(r.PathValue("number"), 10, 64)
	if err != nil || n < 1 {
		w.WriteHeader(400)
		return
	}
	var doc json.RawMessage
	err = a.db.QueryRow(r.Context(), "SELECT document FROM project_versions WHERE owner=$1 AND project_id=$2 AND revision=$3", u.ID, r.PathValue("id"), n).Scan(&doc)
	if errors.Is(err, pgx.ErrNoRows) {
		w.WriteHeader(404)
		return
	}
	if err != nil {
		w.WriteHeader(503)
		return
	}
	jsonResponse(w, 200, doc)
}
