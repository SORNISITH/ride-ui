package rideui

import (
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestPages(t *testing.T) {
	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.Use(func(c *gin.Context) { c.Header("Permissions-Policy", "geolocation=()") })
	m := New(Config{Title: "<Go>", CSS: ":root{--primary:#0a7}", Texts: map[string]string{"Where to?": "</script><b>ទៅណា?"}, Live: "/api/live"})
	if err := m.Mount(r.Group("/x"), "/api/rides", "/auth/login"); err != nil {
		t.Fatal(err)
	}
	get := func(path string, status int) string {
		t.Helper()
		w := httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest("GET", path, nil))
		if w.Code != status {
			t.Fatal(path, w.Code)
		}
		if status == 200 && !strings.Contains(path, "/web/") && w.Header().Get("Permissions-Policy") != "camera=(), microphone=(), geolocation=(self)" {
			t.Error(path, "cannot ask for the position")
		}
		return w.Body.String()
	}
	page := get("/x/ride", 200)
	for _, want := range []string{"&lt;Go&gt;", "--primary:#0a7", `"api":"/x/api/rides"`, `"mode":"rider"`, `"login":"/auth/login"`, `src="/x/ride/web/ride.js"`, "ទៅណា?"} {
		if !strings.Contains(page, want) {
			t.Error("missing ", want)
		}
	}
	if strings.Contains(page, "</script><b>") {
		t.Error("a text ends the script")
	}
	if !strings.Contains(get("/x/ride/driver", 200), `"mode":"driver"`) || strings.Contains(get("/x/ride/admin", 200), `id="map"`) {
		t.Error("wrong page")
	}
	for _, name := range []string{"ride.js", "ride.css", "maplibre-gl.mjs", "maplibre-gl-worker.mjs", "maplibre-gl.css"} {
		if len(get("/x/ride/web/"+name, 200)) < 1000 {
			t.Error(name, " is empty")
		}
	}
	get("/x/ride/web/page.html", 404)
	get("/x/ride/web/none.js", 404)
	if New(Config{Theme: "pink"}).Mount(gin.New(), "/", "") == nil || New(Config{Scale: 9}).Mount(gin.New(), "/", "") == nil {
		t.Error("a wrong setting is accepted")
	}
}
