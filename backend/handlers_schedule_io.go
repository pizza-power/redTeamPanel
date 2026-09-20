package main

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
)

const (
	scheduleFormat  = "pentest-panel-schedule"
	scheduleVersion = 1
	maxImportTasks  = 500
)

func addISODays(iso string, n int) (string, bool) {
	t, err := time.Parse(dateLayout, iso)
	if err != nil {
		return "", false
	}
	return t.AddDate(0, 0, n).Format(dateLayout), true
}

func dayOffset(from, to string) *int {
	a, errA := time.Parse(dateLayout, from)
	b, errB := time.Parse(dateLayout, to)
	if errA != nil || errB != nil {
		return nil
	}
	// Both values are calendar dates parsed in UTC, so the difference is an
	// exact number of 24-hour steps.
	n := int(b.Sub(a).Hours() / 24)
	return &n
}

// resolveTaskDates turns offsets and/or absolute dates into YYYY-MM-DD bounds.
// Offsets win when an anchor is known, which is what makes a template reusable
// across engagements that start on different weeks.
func resolveTaskDates(t ScheduleTaskJSON, anchor string) (start, end string, err error) {
	if t.StartOffset != nil {
		if anchor == "" {
			return "", "", fmt.Errorf("task %q uses start_offset but no kickoff date is available", t.Title)
		}
		startOffset := *t.StartOffset
		endOffset := startOffset
		if t.EndOffset != nil {
			endOffset = *t.EndOffset
		} else if t.DurationDays != nil {
			if *t.DurationDays < 1 {
				return "", "", fmt.Errorf("task %q duration_days must be >= 1", t.Title)
			}
			endOffset = startOffset + *t.DurationDays - 1
		}
		var ok bool
		start, ok = addISODays(anchor, startOffset)
		if !ok {
			return "", "", fmt.Errorf("invalid kickoff date %q", anchor)
		}
		end, ok = addISODays(anchor, endOffset)
		if !ok {
			return "", "", fmt.Errorf("invalid kickoff date %q", anchor)
		}
		if endOffset < startOffset {
			return "", "", fmt.Errorf("task %q ends before it starts", t.Title)
		}
		return start, end, nil
	}

	start, end, ok := normalizeDates(t.StartDate, t.EndDate)
	if !ok {
		return "", "", fmt.Errorf("task %q has invalid dates", t.Title)
	}
	if t.DurationDays != nil && start != "" {
		if *t.DurationDays < 1 {
			return "", "", fmt.Errorf("task %q duration_days must be >= 1", t.Title)
		}
		shifted, ok := addISODays(start, *t.DurationDays-1)
		if !ok {
			return "", "", fmt.Errorf("task %q has invalid dates", t.Title)
		}
		end = shifted
	}
	return start, end, nil
}

func shiftByAnchor(date, fromAnchor, toAnchor string) string {
	if date == "" || fromAnchor == "" || toAnchor == "" || fromAnchor == toAnchor {
		return date
	}
	off := dayOffset(fromAnchor, date)
	if off == nil {
		return date
	}
	shifted, ok := addISODays(toAnchor, *off)
	if !ok {
		return date
	}
	return shifted
}

func lookupUsers() (byName map[string]User, err error) {
	rows, err := db.Query("SELECT " + userColumns + " FROM users")
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	byName = map[string]User{}
	for rows.Next() {
		var u User
		if err := rows.Scan(&u.ID, &u.Username, &u.DisplayName, &u.Role, &u.Initials, &u.Color, &u.Active, &u.CreatedAt, &u.UpdatedAt); err != nil {
			return nil, err
		}
		byName[strings.ToLower(u.Username)] = u
		if dn := strings.ToLower(strings.TrimSpace(u.DisplayName)); dn != "" {
			if _, exists := byName[dn]; !exists {
				byName[dn] = u
			}
		}
	}
	return byName, rows.Err()
}

func loadScheduleTasks(engagementID int) ([]TimelineTask, error) {
	rows, err := db.Query(
		`SELECT id, engagement_id, title, description, phase, start_date, end_date, status, sort_index, created_at, updated_at
		 FROM timeline_tasks WHERE engagement_id = ?
		 ORDER BY sort_index, start_date, id`,
		engagementID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	assignees, err := loadTaskAssignees(engagementID)
	if err != nil {
		return nil, err
	}

	tasks := []TimelineTask{}
	for rows.Next() {
		var t TimelineTask
		if err := rows.Scan(&t.ID, &t.EngagementID, &t.Title, &t.Description, &t.Phase,
			&t.StartDate, &t.EndDate, &t.Status, &t.SortIndex, &t.CreatedAt, &t.UpdatedAt); err != nil {
			return nil, err
		}
		t.Assignees = assignees[t.ID]
		if t.Assignees == nil {
			t.Assignees = []User{}
		}
		tasks = append(tasks, t)
	}
	return tasks, rows.Err()
}

func buildScheduleDocument(e Engagement, tasks []TimelineTask) ScheduleDocument {
	anchor := e.StartDate
	if anchor == "" {
		for _, t := range tasks {
			if t.StartDate != "" && (anchor == "" || t.StartDate < anchor) {
				anchor = t.StartDate
			}
		}
	}

	out := ScheduleDocument{
		Format:    scheduleFormat,
		Version:   scheduleVersion,
		Name:      e.Name,
		StartDate: e.StartDate,
		EndDate:   e.EndDate,
		Tasks:     make([]ScheduleTaskJSON, 0, len(tasks)),
	}
	if e.StartDate != "" && e.EndDate != "" {
		if off := dayOffset(e.StartDate, e.EndDate); off != nil {
			d := *off + 1
			out.DurationDays = &d
		}
	}

	for _, t := range tasks {
		item := ScheduleTaskJSON{
			Title:       t.Title,
			Description: t.Description,
			Phase:       t.Phase,
			StartDate:   t.StartDate,
			EndDate:     t.EndDate,
			Status:      t.Status,
		}
		if len(t.Assignees) > 0 {
			item.Assignees = make([]string, 0, len(t.Assignees))
			for _, a := range t.Assignees {
				item.Assignees = append(item.Assignees, a.Username)
			}
		}
		if anchor != "" && t.StartDate != "" {
			item.StartOffset = dayOffset(anchor, t.StartDate)
			if t.EndDate != "" {
				item.EndOffset = dayOffset(anchor, t.EndDate)
			}
			if item.StartOffset != nil && item.EndOffset != nil {
				d := *item.EndOffset - *item.StartOffset + 1
				item.DurationDays = &d
			}
		}
		out.Tasks = append(out.Tasks, item)
	}
	return out
}

func ExportScheduleJSON(c *gin.Context) {
	engagementID, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid engagement ID"})
		return
	}

	e, err := loadEngagement(engagementID)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Engagement not found"})
		return
	}

	tasks, err := loadScheduleTasks(engagementID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	doc := buildScheduleDocument(e, tasks)
	filename := "schedule.json"
	if e.Name != "" {
		filename = "schedule-" + sanitizeFilename(e.Name) + ".json"
	}
	c.Header("Content-Disposition", fmt.Sprintf(`attachment; filename=%q`, filename))
	c.JSON(http.StatusOK, doc)
}

func sanitizeFilename(s string) string {
	s = strings.ToLower(strings.TrimSpace(s))
	var b strings.Builder
	lastDash := false
	for _, r := range s {
		switch {
		case r >= 'a' && r <= 'z', r >= '0' && r <= '9':
			b.WriteRune(r)
			lastDash = false
		default:
			if !lastDash && b.Len() > 0 {
				b.WriteByte('-')
				lastDash = true
			}
		}
	}
	out := strings.Trim(b.String(), "-")
	if out == "" {
		return "schedule"
	}
	return out
}

type scheduleImportRequest struct {
	Mode         string             `json:"mode"`
	AnchorDate   string             `json:"anchor_date"`
	Schedule     json.RawMessage    `json:"schedule"`
	Format       string             `json:"format"`
	Version      int                `json:"version"`
	Name         string             `json:"name"`
	StartDate    string             `json:"start_date"`
	EndDate      string             `json:"end_date"`
	DurationDays *int               `json:"duration_days"`
	Tasks        []ScheduleTaskJSON `json:"tasks"`
}

func parseScheduleImport(body []byte) (mode, anchor string, doc ScheduleDocument, err error) {
	var wrap scheduleImportRequest
	if err := json.Unmarshal(body, &wrap); err != nil {
		return "", "", doc, fmt.Errorf("not valid JSON: %w", err)
	}

	mode = strings.ToLower(strings.TrimSpace(wrap.Mode))
	if mode == "" {
		mode = "replace"
	}
	if mode != "replace" && mode != "append" {
		return "", "", doc, fmt.Errorf("mode must be replace or append")
	}
	anchor = strings.TrimSpace(wrap.AnchorDate)

	if len(wrap.Schedule) > 0 && wrap.Schedule[0] == '{' {
		if err := json.Unmarshal(wrap.Schedule, &doc); err != nil {
			return "", "", doc, fmt.Errorf("schedule is not valid JSON: %w", err)
		}
	} else {
		doc = ScheduleDocument{
			Format:       wrap.Format,
			Version:      wrap.Version,
			Name:         wrap.Name,
			StartDate:    wrap.StartDate,
			EndDate:      wrap.EndDate,
			DurationDays: wrap.DurationDays,
			Tasks:        wrap.Tasks,
		}
	}

	if doc.Tasks == nil {
		doc.Tasks = []ScheduleTaskJSON{}
	}
	if len(doc.Tasks) > maxImportTasks {
		return "", "", doc, fmt.Errorf("too many tasks (%d); maximum is %d", len(doc.Tasks), maxImportTasks)
	}
	if doc.Format != "" && doc.Format != scheduleFormat {
		return "", "", doc, fmt.Errorf("unknown format %q; expected %q", doc.Format, scheduleFormat)
	}
	return mode, anchor, doc, nil
}

func ImportScheduleJSON(c *gin.Context) {
	engagementID, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid engagement ID"})
		return
	}

	e, err := loadEngagement(engagementID)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Engagement not found"})
		return
	}

	body, err := io.ReadAll(io.LimitReader(c.Request.Body, 2<<20))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Could not read body"})
		return
	}

	mode, anchor, doc, err := parseScheduleImport(body)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	// Kickoff date: explicit anchor, then the document, then the engagement.
	if anchor == "" {
		anchor = strings.TrimSpace(doc.StartDate)
	}
	if anchor == "" {
		anchor = e.StartDate
	}

	needsOffsets := false
	for _, t := range doc.Tasks {
		if t.StartOffset != nil {
			needsOffsets = true
			break
		}
	}
	if needsOffsets && anchor == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "This template uses day offsets. Set the engagement start date or pass anchor_date."})
		return
	}

	users, err := lookupUsers()
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	tx, err := db.Begin()
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer tx.Rollback()

	if mode == "replace" {
		if _, err := tx.Exec("DELETE FROM timeline_tasks WHERE engagement_id = ?", engagementID); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
	}

	var nextIndex int
	if err := tx.QueryRow(
		"SELECT COALESCE(MAX(sort_index), -1) + 1 FROM timeline_tasks WHERE engagement_id = ?",
		engagementID,
	).Scan(&nextIndex); err != nil && err != sql.ErrNoRows {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	warnings := []string{}
	imported := 0
	skipped := 0
	now := time.Now()
	shiftFrom := strings.TrimSpace(doc.StartDate)

	insertTask, err := tx.Prepare(
		`INSERT INTO timeline_tasks (engagement_id, title, description, phase, start_date, end_date, status, sort_index, created_at, updated_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer insertTask.Close()

	assignStmt, err := tx.Prepare(
		"INSERT OR IGNORE INTO timeline_task_assignees (task_id, user_id) VALUES (?, ?)",
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer assignStmt.Close()

	staffStmt, err := tx.Prepare(
		"INSERT OR IGNORE INTO engagement_members (engagement_id, user_id) VALUES (?, ?)",
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer staffStmt.Close()

	for i, raw := range doc.Tasks {
		title := strings.TrimSpace(raw.Title)
		if title == "" {
			skipped++
			warnings = append(warnings, fmt.Sprintf("task %d skipped: title is required", i+1))
			continue
		}
		raw.Title = title

		// Absolute-date templates re-anchor when the kickoff moved.
		if raw.StartOffset == nil && shiftFrom != "" && anchor != "" && shiftFrom != anchor {
			raw.StartDate = shiftByAnchor(raw.StartDate, shiftFrom, anchor)
			raw.EndDate = shiftByAnchor(raw.EndDate, shiftFrom, anchor)
		}

		start, end, err := resolveTaskDates(raw, anchor)
		if err != nil {
			skipped++
			warnings = append(warnings, err.Error())
			continue
		}

		status := raw.Status
		if !taskStatuses[status] {
			if status != "" {
				warnings = append(warnings, fmt.Sprintf("task %q: unknown status %q, defaulting to planned", title, status))
			}
			status = "planned"
		}

		res, err := insertTask.Exec(
			engagementID, title, raw.Description, strings.TrimSpace(raw.Phase),
			start, end, status, nextIndex, now, now,
		)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		taskID, _ := res.LastInsertId()
		nextIndex++
		imported++

		for _, name := range raw.Assignees {
			key := strings.ToLower(strings.TrimSpace(name))
			if key == "" {
				continue
			}
			u, ok := users[key]
			if !ok {
				warnings = append(warnings, fmt.Sprintf("task %q: unknown assignee %q (skipped)", title, name))
				continue
			}
			assignStmt.Exec(taskID, u.ID)
			staffStmt.Exec(engagementID, u.ID)
		}
	}

	// Persist the test window: prefer the resolved kickoff plus duration/end.
	newStart := e.StartDate
	newEnd := e.EndDate
	if anchor != "" {
		newStart = anchor
	}
	if doc.EndDate != "" {
		newEnd = doc.EndDate
		if shiftFrom != "" && anchor != "" {
			newEnd = shiftByAnchor(doc.EndDate, shiftFrom, anchor)
		}
	} else if doc.DurationDays != nil && newStart != "" {
		if *doc.DurationDays >= 1 {
			if shifted, ok := addISODays(newStart, *doc.DurationDays-1); ok {
				newEnd = shifted
			}
		}
	}
	if newStart != e.StartDate || newEnd != e.EndDate {
		if start, end, ok := normalizeWindow(newStart, newEnd); ok {
			if _, err := tx.Exec(
				"UPDATE engagements SET start_date = ?, end_date = ?, updated_at = ? WHERE id = ?",
				start, end, now, engagementID,
			); err != nil {
				c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
				return
			}
		}
	}

	if err := tx.Commit(); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	updated, _ := loadEngagement(engagementID)
	c.JSON(http.StatusOK, gin.H{
		"imported":   imported,
		"skipped":    skipped,
		"warnings":   warnings,
		"engagement": updated,
	})
}

func ScheduleSpec(c *gin.Context) {
	c.Header("Content-Type", "text/markdown; charset=utf-8")
	c.Header("Content-Disposition", `inline; filename="schedule-json.md"`)
	c.String(http.StatusOK, scheduleSpecMarkdown)
}

func ScheduleExample(c *gin.Context) {
	c.Header("Content-Type", "application/json; charset=utf-8")
	c.Header("Content-Disposition", `attachment; filename="schedule-template.example.json"`)
	c.Data(http.StatusOK, "application/json; charset=utf-8", scheduleExampleJSON)
}
