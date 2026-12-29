package main

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"google.golang.org/api/idtoken"
)

const origin = "https://example.test"

func payload(subject string) *idtoken.Payload {
	return &idtoken.Payload{Subject: subject, Issuer: "https://accounts.google.com", Audience: "client", Expires: time.Now().Unix() + 600, Claims: map[string]any{"nonce": "nonce", "email": subject + "@example.test", "email_verified": true}}
}

func call(t *testing.T, a *api, method, path, body, owner, session string, want int) *httptest.ResponseRecorder {
	t.Helper()
	r := httptest.NewRequest(method, origin+"/api/"+path, strings.NewReader(body))
	r.Header.Set("Origin", origin)
	r.Header.Set("Content-Type", "application/json")
	r.Header.Set("X-Forma-Account", owner)
	if session != "" {
		r.AddCookie(&http.Cookie{Name: "forma_session", Value: session})
	}
	if path == "login" {
		r.AddCookie(&http.Cookie{Name: "forma_nonce", Value: "nonce"})
	}
	w := httptest.NewRecorder()
	a.routes().ServeHTTP(w, r)
	if w.Code != want {
		t.Fatalf("%s %s got %d, expected %d", method, path, w.Code, want)
	}
	return w
}

func TestLoginChecks(t *testing.T) {
	a := &api{origin: origin, client: "client", secure: true}
	call(t, a, "POST", "challenge", "{}", "", "", 200)
	a.origin = "https://another.example.test"
	call(t, a, "POST", "challenge", "{}", "", "", 403)
	a.origin = origin
	for _, tamper := range []func(*idtoken.Payload){
		func(p *idtoken.Payload) { p.Audience = "wrong" },
		func(p *idtoken.Payload) { p.Issuer = "wrong" },
		func(p *idtoken.Payload) { p.Subject = "" },
		func(p *idtoken.Payload) { p.Expires = 1 },
		func(p *idtoken.Payload) { p.Claims["nonce"] = "mismatch" },
		func(p *idtoken.Payload) { p.Claims["email_verified"] = false },
	} {
		a.verify = func(context.Context, string, string) (*idtoken.Payload, error) {
			p := payload("user")
			tamper(p)
			return p, nil
		}
		call(t, a, "POST", "login", `{"credential":"test"}`, "", "", 401)
	}
	call(t, a, "GET", "projects", "", "", "", 401)
}

func TestProjectSessions(t *testing.T) {
	dsn := os.Getenv("FORMA_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("Set FORMA_TEST_DATABASE_URL to a test database")
	}
	ctx := t.Context()
	db, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if _, err = db.Exec(ctx, schema); err != nil {
		t.Fatal(err)
	}
	a := &api{db: db, origin: origin, client: "client", secure: true, verify: func(_ context.Context, credential, client string) (*idtoken.Payload, error) {
		if client != "client" {
			return nil, fmt.Errorf("bad client")
		}
		return payload(credential), nil
	}}
	login := func() (string, string) {
		subject := random()
		w := call(t, a, "POST", "login", `{"credential":"`+subject+`"}`, "", "", 200)
		var user account
		if json.Unmarshal(w.Body.Bytes(), &user) != nil || user.ID == "" {
			t.Fatal("missing account")
		}
		for _, c := range w.Result().Cookies() {
			if c.Name == "forma_session" && c.HttpOnly && c.Secure && c.SameSite == http.SameSiteStrictMode && c.Value != "" {
				return user.ID, c.Value
			}
		}
		t.Fatal("missing secure session")
		return "", ""
	}
	u, s := login()
	b, other := login()
	defer db.Exec(ctx, "delete from accounts where id in ($1,$2)", u, b)
	call(t, a, "GET", "session", "", "", s, 200)
	call(t, a, "GET", "projects", "", b, s, 403)
	edit := func(base int, mutation string) string {
		return fmt.Sprintf(`{"base":%d,"mutation":"%s","project":{"id":"plan","name":"%s","status":"active","modified":1,"favorite":false,"cover":-1,"floors":[{"name":"Ground","id":"ground","items":[],"openings":[],"rooms":[]}]}}`, base, mutation, mutation)
	}
	save := func(base int, mutation string, code int) *httptest.ResponseRecorder {
		return call(t, a, "PUT", "projects/plan", edit(base, mutation), u, s, code)
	}
	call(t, a, "PUT", "projects/other", edit(0, "one"), u, s, 400)
	save(0, "one", 200)
	save(0, "one", 200)
	save(1, "two", 200)
	call(t, a, "GET", "projects/plan/versions/1", "", b, other, 404)
	call(t, a, "GET", "projects/plan/versions/1", "", u, s, 200)
	if strings.TrimSpace(call(t, a, "GET", "projects/plan/versions", "", b, other, 200).Body.String()) != "[]" {
		t.Fatal("exposed history")
	}
	if !strings.Contains(call(t, a, "GET", "projects/plan/versions?before=2", "", u, s, 200).Body.String(), "one") {
		t.Fatal("missing version")
	}
	conflict := save(1, "three", 409)
	var latest revision
	if json.Unmarshal(conflict.Body.Bytes(), &latest) != nil || latest.Mutation != "two" || latest.Number != 2 {
		t.Fatal("missing conflict")
	}
	if strings.TrimSpace(call(t, a, "GET", "projects", "", b, other, 200).Body.String()) != "[]" {
		t.Fatal("exposed another owner's project")
	}
	call(t, a, "PUT", "projects/plan", edit(0, "private"), b, other, 200)
	var list []revision
	if json.Unmarshal(call(t, a, "GET", "projects", "", u, s, 200).Body.Bytes(), &list) != nil || len(list) != 1 || list[0].Mutation != "two" {
		t.Fatal("wrong private gallery")
	}
	call(t, a, "POST", "logout", "{}", u, s, 204)
	call(t, a, "GET", "projects", "", u, s, 401)
	if _, err = db.Exec(ctx, "update sessions set expires_at=now() where owner=$1", b); err != nil {
		t.Fatal(err)
	}
	call(t, a, "GET", "projects", "", b, other, 401)
}
