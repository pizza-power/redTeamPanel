package main

import (
	"embed"
	"io/fs"
	"log"
	"net/http"

	"github.com/gin-contrib/cors"
	"github.com/gin-gonic/gin"
)

//go:embed frontend_dist/*
var frontendFS embed.FS

func main() {
	cfg := LoadConfig()

	InitDB(cfg.DataDir)
	SeedSampleData()
	InitAuth(cfg.JWTSecret)
	SetDataDir(cfg.DataDir)

	gin.SetMode(gin.ReleaseMode)
	r := gin.Default()
	r.MaxMultipartMemory = 50 << 20 // 50 MB

	r.Use(cors.New(cors.Config{
		AllowOrigins:     []string{"*"},
		AllowMethods:     []string{"GET", "POST", "PUT", "DELETE", "OPTIONS"},
		AllowHeaders:     []string{"Origin", "Content-Type", "Authorization"},
		AllowCredentials: true,
	}))

	r.POST("/api/login", LoginHandler(cfg))

	// File downloads served without auth header requirement
	// (files use UUID names so URLs are unguessable)
	r.GET("/api/evidence/:id/download", DownloadEvidence)
	r.GET("/api/note-attachments/:attachmentId/download", DownloadNoteAttachment)

	api := r.Group("/api")
	api.Use(AuthMiddleware())
	{
		api.GET("/engagements", ListEngagements)
		api.GET("/engagements/:id", GetEngagement)
		api.POST("/engagements", CreateEngagement)
		api.PUT("/engagements/:id", UpdateEngagement)
		api.DELETE("/engagements/:id", DeleteEngagement)

		api.GET("/engagements/:id/notes", ListEngagementNotes)
		api.POST("/engagements/:id/notes", CreateEngagementNote)
		api.PUT("/engagements/:id/notes/:noteId", UpdateEngagementNote)
		api.DELETE("/engagements/:id/notes/:noteId", DeleteEngagementNote)
		api.POST("/engagements/:id/notes/:noteId/attachments", UploadNoteAttachment)
		api.DELETE("/note-attachments/:attachmentId", DeleteNoteAttachment)

		api.GET("/engagements/:id/test-plan", GetTestPlan)
		api.PUT("/engagements/:id/test-plan", UpdateTestPlan)

		api.GET("/engagements/:id/findings", ListFindings)
		api.GET("/engagements/:id/findings/csv", ExportFindingsCSV)
		api.POST("/engagements/:id/findings", CreateFinding)
		api.POST("/engagements/:id/findings/from-template", CreateFindingFromTemplate)

		api.GET("/findings/:id", GetFinding)
		api.PUT("/findings/:id", UpdateFinding)
		api.DELETE("/findings/:id", DeleteFinding)
		api.GET("/findings/:id/json", GetFindingJSON)

		api.POST("/findings/:id/evidence", UploadEvidence)
		api.DELETE("/evidence/:id", DeleteEvidence)

		api.GET("/templates", func(c *gin.Context) {
			c.JSON(http.StatusOK, Templates)
		})
	}

	// Serve frontend - try embedded files first, then fallback to local dev
	distFS, err := fs.Sub(frontendFS, "frontend_dist")
	if err != nil {
		log.Println("No embedded frontend found, serving API only")
	} else {
		fileServer := http.FileServer(http.FS(distFS))
		r.NoRoute(func(c *gin.Context) {
			// Try to serve the file directly
			path := c.Request.URL.Path
			f, err := distFS.Open(path[1:]) // strip leading /
			if err == nil {
				f.Close()
				fileServer.ServeHTTP(c.Writer, c.Request)
				return
			}
			// Fallback to index.html for SPA routing
			c.Request.URL.Path = "/"
			fileServer.ServeHTTP(c.Writer, c.Request)
		})
	}

	log.Printf("Red Team Panel starting on :%s", cfg.Port)
	log.Printf("Login with username: %s", cfg.Username)
	if err := r.Run(":" + cfg.Port); err != nil {
		log.Fatal(err)
	}
}
