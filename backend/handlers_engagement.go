package main

import (
	"encoding/csv"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
)

const engagementColumns = `id, name, description, COALESCE(start_date, ''), COALESCE(end_date, ''), created_at, updated_at`

func scanEngagement(row interface{ Scan(...interface{}) error }) (Engagement, error) {
	var e Engagement
	err := row.Scan(&e.ID, &e.Name, &e.Description, &e.StartDate, &e.EndDate, &e.CreatedAt, &e.UpdatedAt)
	return e, err
}

func loadEngagement(id int) (Engagement, error) {
	e, err := scanEngagement(db.QueryRow(
		"SELECT "+engagementColumns+" FROM engagements WHERE id = ?", id,
	))
	if err != nil {
		return e, err
	}
	db.QueryRow("SELECT COUNT(*) FROM findings WHERE engagement_id = ?", id).Scan(&e.FindingCount)
	return e, nil
}

func GetEngagement(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid ID"})
		return
	}

	e, err := loadEngagement(id)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Engagement not found"})
		return
	}
	c.JSON(http.StatusOK, e)
}

func ExportFindingsCSV(c *gin.Context) {
	engagementID, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid engagement ID"})
		return
	}

	rows, err := db.Query(`
		SELECT id, title, date, type, severity, status, notes, location, validated, ticketed, ticket_ref, created_at
		FROM findings WHERE engagement_id = ?
		ORDER BY created_at DESC
	`, engagementID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()

	c.Header("Content-Type", "text/csv")
	c.Header("Content-Disposition", fmt.Sprintf("attachment; filename=findings-engagement-%d.csv", engagementID))

	w := csv.NewWriter(c.Writer)
	w.Write([]string{"ID", "Title", "Date", "Type", "Severity", "Status", "Notes", "Location", "Validated", "Ticketed", "Ticket Ref", "Created At"})

	for rows.Next() {
		var id int
		var title, date, fType, severity, status, notes, location, ticketRef string
		var validated, ticketed bool
		var createdAt time.Time
		rows.Scan(&id, &title, &date, &fType, &severity, &status, &notes, &location, &validated, &ticketed, &ticketRef, &createdAt)
		w.Write([]string{
			strconv.Itoa(id), title, date, fType, severity, status, notes, location,
			strconv.FormatBool(validated), strconv.FormatBool(ticketed), ticketRef, createdAt.Format(time.RFC3339),
		})
	}

	w.Flush()
}

func ListEngagements(c *gin.Context) {
	rows, err := db.Query(`
		SELECT e.id, e.name, e.description, COALESCE(e.start_date, ''), COALESCE(e.end_date, ''),
		       e.created_at, e.updated_at, COUNT(f.id) as finding_count
		FROM engagements e
		LEFT JOIN findings f ON f.engagement_id = e.id
		GROUP BY e.id
		ORDER BY e.updated_at DESC
	`)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()

	engagements := []Engagement{}
	for rows.Next() {
		var e Engagement
		if err := rows.Scan(&e.ID, &e.Name, &e.Description, &e.StartDate, &e.EndDate, &e.CreatedAt, &e.UpdatedAt, &e.FindingCount); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		engagements = append(engagements, e)
	}

	c.JSON(http.StatusOK, engagements)
}

type engagementInput struct {
	Name        string `json:"name"`
	Description string `json:"description"`
	StartDate   string `json:"start_date"`
	EndDate     string `json:"end_date"`
}

func CreateEngagement(c *gin.Context) {
	var input engagementInput
	if err := c.ShouldBindJSON(&input); err != nil || strings.TrimSpace(input.Name) == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Name is required"})
		return
	}

	start, end, ok := normalizeWindow(input.StartDate, input.EndDate)
	if !ok {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid dates: use YYYY-MM-DD and ensure the end is not before the start"})
		return
	}

	now := time.Now()
	result, err := db.Exec(
		"INSERT INTO engagements (name, description, start_date, end_date, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
		strings.TrimSpace(input.Name), input.Description, start, end, now, now,
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	id, _ := result.LastInsertId()
	c.JSON(http.StatusCreated, Engagement{
		ID:          int(id),
		Name:        strings.TrimSpace(input.Name),
		Description: input.Description,
		StartDate:   start,
		EndDate:     end,
		CreatedAt:   now,
		UpdatedAt:   now,
	})
}

func UpdateEngagement(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid ID"})
		return
	}

	var input engagementInput
	if err := c.ShouldBindJSON(&input); err != nil || strings.TrimSpace(input.Name) == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Name is required"})
		return
	}

	start, end, ok := normalizeWindow(input.StartDate, input.EndDate)
	if !ok {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid dates: use YYYY-MM-DD and ensure the end is not before the start"})
		return
	}

	now := time.Now()
	res, err := db.Exec(
		"UPDATE engagements SET name = ?, description = ?, start_date = ?, end_date = ?, updated_at = ? WHERE id = ?",
		strings.TrimSpace(input.Name), input.Description, start, end, now, id,
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	rows, _ := res.RowsAffected()
	if rows == 0 {
		c.JSON(http.StatusNotFound, gin.H{"error": "Engagement not found"})
		return
	}

	e, err := loadEngagement(id)
	if err != nil {
		c.JSON(http.StatusOK, gin.H{"message": "Updated"})
		return
	}
	c.JSON(http.StatusOK, e)
}

func DeleteEngagement(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid ID"})
		return
	}

	// Delete evidence files from disk
	rows, err := db.Query(
		"SELECT e.filename, f.id FROM evidence e JOIN findings f ON e.finding_id = f.id WHERE f.engagement_id = ?", id,
	)
	if err == nil {
		defer rows.Close()
		for rows.Next() {
			var filename string
			var findingID int
			rows.Scan(&filename, &findingID)
			removeEvidenceFile(findingID, filename)
		}
	}

	removeEngagementFiles(id)

	_, err = db.Exec("DELETE FROM engagements WHERE id = ?", id)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.Status(http.StatusNoContent)
}
