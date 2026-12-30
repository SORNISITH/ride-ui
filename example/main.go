// Demo of ride-ui: go run ./example, then open http://127.0.0.1:8137
package main

import (
	_ "embed"
	"html/template"
	"log"
	"net/http"

	rideui "github.com/SORNISITH/ride-ui"
	themeui "github.com/SORNISITH/theme-ui"
	"github.com/gin-gonic/gin"
)

//go:embed index.html
var pageText string

var page = template.Must(template.New("page").Parse(pageText))

// check [Private]: stops the demo on a setup error.
func check(err error) {
	if err != nil {
		log.Fatal(err)
	}
}

func main() {
	r := gin.New()
	check(themeui.New(themeui.Config{Router: r, Pick: func(c *gin.Context) themeui.Theme {
		name, _ := c.Cookie("theme")
		theme, _ := themeui.Find(name)
		return theme
	}}).Init())
	r.GET("/", func(c *gin.Context) {
		if name, set := c.GetQuery("theme"); set {
			if theme, ok := themeui.Find(name); ok {
				c.SetCookie("theme", theme.Name, 0, "/", "", false, true)
			} else {
				c.SetCookie("theme", "", -1, "/", "", false, true)
			}
			c.Redirect(http.StatusSeeOther, "/")
			return
		}
		name, _ := c.Cookie("theme")
		theme, _ := themeui.Find(name)
		c.Header("Content-Type", "text/html; charset=utf-8")
		if err := page.Execute(c.Writer, gin.H{"Themes": themeui.Themes, "Theme": theme}); err != nil {
			log.Print(err)
		}
	})

	api := r.Group("/api/rides")
	api.GET("/now", func(c *gin.Context) { c.JSON(http.StatusOK, gin.H{"ride": nil, "job": nil}) })
	api.POST("/plan", func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{"meters": 2400, "seconds": 420, "currency": "KHR", "prices": gin.H{"tuktuk": 6000, "car": 12000}})
	})
	api.GET("/driver", func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{"id": "d1", "name": "Sophea", "phone": "012 345 678", "vehicle": "tuktuk", "plate": "PP-1234", "approved": true, "online": true})
	})
	api.GET("/admin/drivers", func(c *gin.Context) {
		c.JSON(http.StatusOK, []gin.H{{"id": "d1", "name": "Sophea", "phone": "012 345 678", "vehicle": "tuktuk", "plate": "PP-1234", "approved": true, "online": true}})
	})

	check(rideui.New(rideui.Config{Prefix: "/ride"}).Mount(r, "/api/rides", "/login"))
	check(r.Run("127.0.0.1:8137"))
}
