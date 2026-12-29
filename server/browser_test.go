package main

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
	"google.golang.org/api/idtoken"
)

// Exercise the real application, cookie flow and database. Only the Google
// identity provider is substituted, entirely inside the test binary.
func TestBrowser(t *testing.T) {
	if os.Getenv("FORMA_BROWSER_TEST") != "1" {
		t.Skip("Set FORMA_BROWSER_TEST=1 after building the app")
	}
	dsn := os.Getenv("FORMA_TEST_DATABASE_URL")
	if dsn == "" {
		t.Fatal("Set FORMA_TEST_DATABASE_URL")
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
	subject := random()
	defer db.Exec(ctx, "delete from accounts where subject=$1", subject)
	mux := http.NewServeMux()
	s := httptest.NewUnstartedServer(mux)
	origin := "http://" + s.Listener.Addr().String()
	a := &api{db: db, origin: origin, client: "client", verify: func(_ context.Context, credential, client string) (*idtoken.Payload, error) {
		p := payload(subject)
		p.Claims["nonce"] = credential
		return p, nil
	}}
	mux.Handle("/api/", a.routes())
	files := http.FileServer(http.Dir("../dist"))
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/projects/") {
			r.URL.Path = "/"
		}
		files.ServeHTTP(w, r)
	})
	s.Start()
	defer s.Close()
	cmd := exec.CommandContext(ctx, "node", "../tests/e2e/accounts.mjs", origin)
	if out, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("%v\n%s", err, out)
	}
}
