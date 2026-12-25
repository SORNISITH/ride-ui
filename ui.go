// Package rideui:
//
//	rideapi.Config{UI: rideui.New(rideui.Config{Prefix: "/ride", Live: "/api/live"})}
//
// Routes: GET /ride  GET /ride/driver  GET /ride/admin
// Custom: Config{Theme: "dark", CSS: ":root{--primary:#0a7}", Texts: map[string]string{"Where from?": "មកពីណា?"}}
package rideui

import (
	"bytes"
	"cmp"
	"embed"
	"errors"
	"fmt"
	"html/template"
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"
)

//go:embed web
var web embed.FS

var pageTemplate = template.Must(template.ParseFS(web, "web/page.html"))

// Config [Public]: settings of the pages.
type Config struct {
	Prefix   string            // "/ride" (default)
	Title    string            // "Ride" (default)
	Theme    string            // "auto" (default) | "light" | "dark"
	Scale    float64           // 1 (default), 1.25 is bigger
	CSS      string            // ":root{--primary:#0a7}"
	Lang     string            // "en" (default)
	Texts    map[string]string // {"Where from?": "មកពីណា?"}, English text -> your text
	Live     string            // "/api/live" of live-api; "" -> asks again every 4 seconds
	LoginURL string            // the sign-in page of auth-api, else "/login" (default)
	MapStyle string            // "https://tiles.openfreemap.org/styles/liberty" (default), a MapLibre style
	Lat, Lng float64           // 11.5564, 104.9282 (default), first place on the map
}

// Module [Public]: pages for riders, drivers and the owner.
type Module struct{ config Config }

// New [Public]: creates the pages.
func New(config Config) *Module {
	or := func(value *string, fallback string) {
		if *value == "" {
			*value = fallback
		}
	}
	or(&config.Prefix, "/ride")
	or(&config.Title, "Ride")
	or(&config.Theme, "auto")
	or(&config.Lang, "en")
	or(&config.MapStyle, "https://tiles.openfreemap.org/styles/liberty")
	if config.Scale == 0 {
		config.Scale = 1
	}
	if config.Lat == 0 && config.Lng == 0 {
		config.Lat, config.Lng = 11.5564, 104.9282
	}
	if config.Texts == nil {
		config.Texts = map[string]string{}
	}
	return &Module{config}
}

// Mount [Public]: mounts the pages; api is the address of ride-api, login the sign-in page.
func (m *Module) Mount(router gin.IRouter, api, login string) error {
	c := m.config
	c.LoginURL = cmp.Or(c.LoginURL, login, "/login")
	if c.Theme != "auto" && c.Theme != "light" && c.Theme != "dark" {
		return fmt.Errorf("ride-ui: unknown Theme %q", c.Theme)
	}
	if !(c.Scale >= 0.5 && c.Scale <= 3) {
		return errors.New("ride-ui: Scale must be 0.5 to 3")
	}
	base := ""
	if group, ok := router.(interface{ BasePath() string }); ok {
		base = strings.TrimRight(group.BasePath(), "/")
	}
	for path, mode := range map[string]string{"": "rider", "/driver": "driver", "/admin": "admin"} {
		var page bytes.Buffer
		if err := pageTemplate.Execute(&page, map[string]any{
			"Config": c, "CSS": template.CSS(c.CSS), "Mode": mode, "Base": base + c.Prefix,
			"Settings": map[string]any{"mode": mode, "api": base + api, "live": c.Live, "login": c.LoginURL, "style": c.MapStyle, "lat": c.Lat, "lng": c.Lng, "texts": c.Texts},
		}); err != nil {
			return fmt.Errorf("ride-ui: %w", err)
		}
		router.GET(c.Prefix+path, func(g *gin.Context) {
			// The page needs the position of the phone, guard-api forbids it for all other pages.
			g.Header("Permissions-Policy", "camera=(), microphone=(), geolocation=(self)")
			g.Data(http.StatusOK, "text/html; charset=utf-8", page.Bytes())
		})
	}
	router.GET(c.Prefix+"/web/:file", serveFile)
	return nil
}

// serveFile [Route]: GET /ride/web/:file
func serveFile(c *gin.Context) {
	name := c.Param("file")
	kind := "text/javascript; charset=utf-8"
	if strings.HasSuffix(name, ".css") {
		kind = "text/css; charset=utf-8"
	}
	c.Header("X-Content-Type-Options", "nosniff")
	if data, err := web.ReadFile("web/" + name + ".gz"); err == nil {
		c.Header("Content-Encoding", "gzip")
		c.Header("Cache-Control", "public, max-age=604800")
		c.Data(http.StatusOK, kind, data)
		return
	}
	data, err := web.ReadFile("web/" + name)
	if err != nil || name == "page.html" || strings.HasSuffix(name, ".gz") {
		c.Status(http.StatusNotFound)
		return
	}
	c.Header("Cache-Control", "no-cache")
	c.Data(http.StatusOK, kind, data)
}
