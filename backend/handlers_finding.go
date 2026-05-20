package main

import (
	"database/sql"
	"fmt"
	"math"
	"net/http"
	"strconv"
	"time"

	"github.com/gin-gonic/gin"
)

func ListFindings(c *gin.Context) {
	engagementID, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid engagement ID"})
		return
	}

	page, _ := strconv.Atoi(c.DefaultQuery("page", "1"))
	limit, _ := strconv.Atoi(c.DefaultQuery("limit", "20"))
	search := c.Query("search")
	findingType := c.Query("type")
	severity := c.Query("severity")
	status := c.Query("status")

	if page < 1 {
		page = 1
	}
	if limit < 1 || limit > 100 {
		limit = 20
	}
	offset := (page - 1) * limit

	where := "WHERE f.engagement_id = ?"
	args := []interface{}{engagementID}

	if search != "" {
		where += " AND (f.title LIKE ? OR f.notes LIKE ? OR f.location LIKE ?)"
		s := "%" + search + "%"
		args = append(args, s, s, s)
	}
	if findingType != "" {
		where += " AND f.type = ?"
		args = append(args, findingType)
	}
	if severity != "" {
		where += " AND f.severity = ?"
		args = append(args, severity)
	}
	if status != "" {
		where += " AND f.status = ?"
		args = append(args, status)
	}

	var total int
	countQuery := fmt.Sprintf("SELECT COUNT(*) FROM findings f %s", where)
	if err := db.QueryRow(countQuery, args...).Scan(&total); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	query := fmt.Sprintf(`
		SELECT f.id, f.engagement_id, f.title, f.date, f.type, f.severity,
			   f.status, f.notes, f.location, f.validated, f.ticketed, f.ticket_ref,
			   f.created_at, f.updated_at
		FROM findings f %s
		ORDER BY f.created_at DESC
		LIMIT ? OFFSET ?
	`, where)

	args = append(args, limit, offset)
	rows, err := db.Query(query, args...)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()

	findings := []Finding{}
	for rows.Next() {
		var f Finding
		if err := rows.Scan(&f.ID, &f.EngagementID, &f.Title, &f.Date, &f.Type,
			&f.Severity, &f.Status, &f.Notes, &f.Location, &f.Validated, &f.Ticketed, &f.TicketRef,
			&f.CreatedAt, &f.UpdatedAt); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		findings = append(findings, f)
	}

	totalPages := int(math.Ceil(float64(total) / float64(limit)))
	c.JSON(http.StatusOK, PaginatedResponse{
		Data:       findings,
		Total:      total,
		Page:       page,
		Limit:      limit,
		TotalPages: totalPages,
	})
}

func CreateFinding(c *gin.Context) {
	engagementID, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid engagement ID"})
		return
	}

	var input struct {
		Title     string `json:"title" binding:"required"`
		Date      string `json:"date" binding:"required"`
		Type      string `json:"type"`
		Severity  string `json:"severity"`
		Status    string `json:"status"`
		Notes     string `json:"notes"`
		Location  string `json:"location"`
		Validated bool   `json:"validated"`
		Ticketed  bool   `json:"ticketed"`
		TicketRef string `json:"ticket_ref"`
	}
	if err := c.ShouldBindJSON(&input); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Title and date are required"})
		return
	}

	if input.Status == "" {
		input.Status = "open"
	}

	now := time.Now()
	result, err := db.Exec(
		`INSERT INTO findings (engagement_id, title, date, type, severity, status, notes, location, validated, ticketed, ticket_ref, created_at, updated_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		engagementID, input.Title, input.Date, input.Type, input.Severity, input.Status,
		input.Notes, input.Location, input.Validated, input.Ticketed, input.TicketRef, now, now,
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	id, _ := result.LastInsertId()
	c.JSON(http.StatusCreated, Finding{
		ID:           int(id),
		EngagementID: engagementID,
		Title:        input.Title,
		Date:         input.Date,
		Type:         input.Type,
		Severity:     input.Severity,
		Status:       input.Status,
		Notes:        input.Notes,
		Location:     input.Location,
		Validated:    input.Validated,
		Ticketed:     input.Ticketed,
		TicketRef:    input.TicketRef,
		CreatedAt:    now,
		UpdatedAt:    now,
	})
}

func CreateFindingFromTemplate(c *gin.Context) {
	engagementID, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid engagement ID"})
		return
	}

	var input struct {
		TemplateID string `json:"template_id" binding:"required"`
	}
	if err := c.ShouldBindJSON(&input); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "template_id is required"})
		return
	}

	var tmpl *FindingTemplate
	for _, t := range Templates {
		if t.ID == input.TemplateID {
			tmpl = &t
			break
		}
	}
	if tmpl == nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Template not found"})
		return
	}

	now := time.Now()
	date := now.Format("2006-01-02")
	result, err := db.Exec(
		`INSERT INTO findings (engagement_id, title, date, type, severity, status, notes, location, created_at, updated_at)
		 VALUES (?, ?, ?, ?, ?, 'open', ?, '', ?, ?)`,
		engagementID, tmpl.Title, date, tmpl.Type, tmpl.Severity, tmpl.Notes, now, now,
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	id, _ := result.LastInsertId()
	c.JSON(http.StatusCreated, Finding{
		ID:           int(id),
		EngagementID: engagementID,
		Title:        tmpl.Title,
		Date:         date,
		Type:         tmpl.Type,
		Severity:     tmpl.Severity,
		Status:       "open",
		Notes:        tmpl.Notes,
		CreatedAt:    now,
		UpdatedAt:    now,
	})
}

func GetFinding(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid ID"})
		return
	}

	var f Finding
	err = db.QueryRow(`
		SELECT id, engagement_id, title, date, type, severity, status, notes, location,
		       validated, ticketed, ticket_ref, created_at, updated_at
		FROM findings WHERE id = ?
	`, id).Scan(&f.ID, &f.EngagementID, &f.Title, &f.Date, &f.Type, &f.Severity,
		&f.Status, &f.Notes, &f.Location, &f.Validated, &f.Ticketed, &f.TicketRef,
		&f.CreatedAt, &f.UpdatedAt)
	if err == sql.ErrNoRows {
		c.JSON(http.StatusNotFound, gin.H{"error": "Finding not found"})
		return
	}
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	evidenceRows, err := db.Query(
		"SELECT id, finding_id, filename, original_name, mime_type, size_bytes, uploaded_at FROM evidence WHERE finding_id = ?", id,
	)
	if err == nil {
		defer evidenceRows.Close()
		f.Evidence = []Evidence{}
		for evidenceRows.Next() {
			var ev Evidence
			evidenceRows.Scan(&ev.ID, &ev.FindingID, &ev.Filename, &ev.OriginalName, &ev.MimeType, &ev.SizeBytes, &ev.UploadedAt)
			f.Evidence = append(f.Evidence, ev)
		}
	}

	c.JSON(http.StatusOK, f)
}

func UpdateFinding(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid ID"})
		return
	}

	var input struct {
		Title     string `json:"title"`
		Date      string `json:"date"`
		Type      string `json:"type"`
		Severity  string `json:"severity"`
		Status    string `json:"status"`
		Notes     string `json:"notes"`
		Location  string `json:"location"`
		Validated bool   `json:"validated"`
		Ticketed  bool   `json:"ticketed"`
		TicketRef string `json:"ticket_ref"`
	}
	if err := c.ShouldBindJSON(&input); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	now := time.Now()
	res, err := db.Exec(
		`UPDATE findings SET title=?, date=?, type=?, severity=?, status=?, notes=?, location=?,
		 validated=?, ticketed=?, ticket_ref=?, updated_at=?
		 WHERE id=?`,
		input.Title, input.Date, input.Type, input.Severity, input.Status,
		input.Notes, input.Location, input.Validated, input.Ticketed, input.TicketRef, now, id,
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	rows, _ := res.RowsAffected()
	if rows == 0 {
		c.JSON(http.StatusNotFound, gin.H{"error": "Finding not found"})
		return
	}

	c.JSON(http.StatusOK, gin.H{"message": "Updated"})
}

func DeleteFinding(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid ID"})
		return
	}

	rows, err := db.Query("SELECT filename FROM evidence WHERE finding_id = ?", id)
	if err == nil {
		defer rows.Close()
		for rows.Next() {
			var filename string
			rows.Scan(&filename)
			removeEvidenceFile(id, filename)
		}
	}

	_, err = db.Exec("DELETE FROM findings WHERE id = ?", id)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.Status(http.StatusNoContent)
}

func GetFindingJSON(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid ID"})
		return
	}

	var f Finding
	err = db.QueryRow(`
		SELECT id, engagement_id, title, date, type, severity, status, notes, location,
		       validated, ticketed, ticket_ref, created_at, updated_at
		FROM findings WHERE id = ?
	`, id).Scan(&f.ID, &f.EngagementID, &f.Title, &f.Date, &f.Type, &f.Severity,
		&f.Status, &f.Notes, &f.Location, &f.Validated, &f.Ticketed, &f.TicketRef,
		&f.CreatedAt, &f.UpdatedAt)
	if err == sql.ErrNoRows {
		c.JSON(http.StatusNotFound, gin.H{"error": "Finding not found"})
		return
	}
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	evidenceRows, err := db.Query(
		"SELECT id, finding_id, filename, original_name, mime_type, size_bytes, uploaded_at FROM evidence WHERE finding_id = ?", id,
	)
	if err == nil {
		defer evidenceRows.Close()
		f.Evidence = []Evidence{}
		for evidenceRows.Next() {
			var ev Evidence
			evidenceRows.Scan(&ev.ID, &ev.FindingID, &ev.Filename, &ev.OriginalName, &ev.MimeType, &ev.SizeBytes, &ev.UploadedAt)
			f.Evidence = append(f.Evidence, ev)
		}
	}

	c.Header("Content-Disposition", fmt.Sprintf("attachment; filename=finding-%d.json", id))
	c.JSON(http.StatusOK, f)
}
