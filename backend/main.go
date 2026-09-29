package main

import (
	"embed"
	"io/fs"
	"log"
	"net/http"

	"github.com/gin-contrib/cors"
	"github.com/gin-gonic/gin"
)

// all: keeps the embed valid when frontend_dist only has the .gitkeep used
// for local Air/dev builds. Production copies the Vite dist here via ./build.sh.
//
//go:embed all:frontend_dist
var frontendFS embed.FS

func main() {
	cfg := LoadConfig()

	InitDB(cfg.DataDir)
	// The fictional ACME engagement is a dev/demo aid; real deployments start empty.
	if cfg.SeedSamples {
		SeedSampleData()
	}
	InitAuth(cfg.JWTSecret)
	EnsureBootstrapUser(cfg)
	SetDataDir(cfg.DataDir)
	WarmNmapFacets()

	gin.SetMode(gin.ReleaseMode)
	r := gin.Default()
	r.MaxMultipartMemory = 50 << 20 // 50 MB

	// The embedded frontend is same-origin; these origins only cover the Vite
	// dev server. A wildcard cannot be combined with credentials anyway.
	r.Use(cors.New(cors.Config{
		AllowOrigins:     []string{"http://localhost:5173", "http://127.0.0.1:5173"},
		AllowMethods:     []string{"GET", "POST", "PUT", "DELETE", "OPTIONS"},
		AllowHeaders:     []string{"Origin", "Content-Type", "Authorization"},
		AllowCredentials: true,
	}))

	r.POST("/api/login", LoginHandler(cfg))

	// Downloads accept the session cookie as well as a bearer token, since
	// browsers send neither for <img src> or link clicks.
	downloads := r.Group("/api")
	downloads.Use(DownloadAuthMiddleware())
	{
		downloads.GET("/evidence/:id/download", DownloadEvidence)
		downloads.GET("/note-attachments/:attachmentId/download", DownloadNoteAttachment)
		downloads.GET("/engagements/:id/nmap/scans/:scanId/raw", DownloadNmapScan)
		downloads.GET("/engagements/:id/files/:fileId/download", DownloadEngagementFile)
	}

	api := r.Group("/api")
	api.Use(AuthMiddleware())
	{
		api.GET("/me", GetMe)
		api.PUT("/me/password", ChangeOwnPassword)

		api.GET("/users", ListUsers)
		api.POST("/users", CreateUser)
		api.PUT("/users/:id", UpdateUser)
		api.PUT("/users/:id/password", SetUserPassword)
		api.DELETE("/users/:id", DeleteUser)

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

		api.GET("/engagements/:id/members", ListEngagementMembers)
		api.PUT("/engagements/:id/members", SetEngagementMembers)

		api.POST("/engagements/:id/nmap/scans", UploadNmapScans)
		api.GET("/engagements/:id/nmap/scans", ListNmapScans)
		api.DELETE("/engagements/:id/nmap/scans/:scanId", DeleteNmapScan)
		api.GET("/engagements/:id/nmap/jobs", ListNmapImportJobs)
		api.DELETE("/engagements/:id/nmap/jobs/:jobId", DismissNmapImportJob)
		api.GET("/engagements/:id/nmap/ports", QueryNmapPorts)
		api.GET("/engagements/:id/nmap/ports/:portId/detail", GetNmapPortDetail)
		api.GET("/engagements/:id/nmap/hosts", QueryNmapHosts)
		api.GET("/engagements/:id/nmap/host-search", SearchNmapHosts)
		api.GET("/engagements/:id/nmap/facets", NmapFacets)
		api.GET("/engagements/:id/nmap/export", ExportNmapPorts)

		api.GET("/engagements/:id/files", ListEngagementFiles)
		api.POST("/engagements/:id/files", UploadEngagementFiles)
		api.PUT("/engagements/:id/files/:fileId", UpdateEngagementFile)
		api.DELETE("/engagements/:id/files/:fileId", DeleteEngagementFile)

		api.GET("/engagements/:id/tasks", ListTimelineTasks)
		api.POST("/engagements/:id/tasks", CreateTimelineTask)
		api.PUT("/engagements/:id/tasks/:taskId", UpdateTimelineTask)
		api.DELETE("/engagements/:id/tasks/:taskId", DeleteTimelineTask)
		// Separate path rather than /tasks/reorder to avoid colliding with :taskId
		api.PUT("/engagements/:id/task-order", ReorderTimelineTasks)
		api.GET("/engagements/:id/schedule", ExportScheduleJSON)
		api.POST("/engagements/:id/schedule/import", ImportScheduleJSON)
		api.GET("/schedule-spec", ScheduleSpec)
		api.GET("/schedule-example", ScheduleExample)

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

	// Serve the embedded SPA when a production frontend build is present.
	// Air/dev checkouts only have frontend_dist/.gitkeep, so the API still
	// starts and Vite on :5173 is used instead.
	distFS, err := fs.Sub(frontendFS, "frontend_dist")
	if err != nil {
		log.Println("No embedded frontend found, serving API only")
	} else if _, err := distFS.Open("index.html"); err != nil {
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

	log.Printf("Pentest Panel starting on :%s", cfg.Port)
	log.Printf("Login with username: %s", cfg.Username)
	if err := r.Run(":" + cfg.Port); err != nil {
		log.Fatal(err)
	}
}
