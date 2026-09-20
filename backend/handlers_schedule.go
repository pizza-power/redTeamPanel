package main

import (
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
)

const dateLayout = "2006-01-02"

var taskStatuses = map[string]bool{
	"planned":     true,
	"in_progress": true,
	"blocked":     true,
	"done":        true,
	"skipped":     true,
}

// Dates are stored as YYYY-MM-DD text rather than timestamps so schedule bars
// never shift a day because of timezone conversion.
func normalizeDates(start, end string) (string, string, bool) {
	start = strings.TrimSpace(start)
	end = strings.TrimSpace(end)

	// A single-day task may supply either bound, so mirror whichever is missing
	// before parsing.
	if start == "" {
		start = end
	}
	if end == "" {
		end = start
	}
	if start == "" {
		return "", "", true
	}

	startTime, err := time.Parse(dateLayout, start)
	if err != nil {
		return "", "", false
	}
	endTime, err := time.Parse(dateLayout, end)
	if err != nil {
		return "", "", false
	}
	if endTime.Before(startTime) {
		return "", "", false
	}
	return start, end, true
}

// normalizeWindow is the engagement-level equivalent: either bound may be
// blank (an open-ended test), but both must be valid dates if present.
func normalizeWindow(start, end string) (string, string, bool) {
	start = strings.TrimSpace(start)
	end = strings.TrimSpace(end)
	if start == "" && end == "" {
		return "", "", true
	}
	var startTime, endTime time.Time
	var err error
	if start != "" {
		startTime, err = time.Parse(dateLayout, start)
		if err != nil {
			return "", "", false
		}
	}
	if end != "" {
		endTime, err = time.Parse(dateLayout, end)
		if err != nil {
			return "", "", false
		}
	}
	if start != "" && end != "" && endTime.Before(startTime) {
		return "", "", false
	}
	return start, end, true
}

func loadTaskAssignees(engagementID int) (map[int][]User, error) {
	rows, err := db.Query(
		`SELECT timeline_task_assignees.task_id, `+userColumns+`
		 FROM timeline_task_assignees
		 JOIN users ON users.id = timeline_task_assignees.user_id
		 JOIN timeline_tasks ON timeline_tasks.id = timeline_task_assignees.task_id
		 WHERE timeline_tasks.engagement_id = ?
		 ORDER BY users.display_name`,
		engagementID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	result := map[int][]User{}
	for rows.Next() {
		var taskID int
		var u User
		if err := rows.Scan(&taskID, &u.ID, &u.Username, &u.DisplayName, &u.Role, &u.Initials, &u.Color, &u.Active, &u.CreatedAt, &u.UpdatedAt); err != nil {
			return nil, err
		}
		result[taskID] = append(result[taskID], u)
	}
	return result, rows.Err()
}

func replaceAssignees(taskID int, userIDs []int) {
	db.Exec("DELETE FROM timeline_task_assignees WHERE task_id = ?", taskID)
	for _, uid := range userIDs {
		// The SELECT guard silently skips IDs that don't match a real user.
		db.Exec(
			"INSERT OR IGNORE INTO timeline_task_assignees (task_id, user_id) SELECT ?, id FROM users WHERE id = ?",
			taskID, uid,
		)
	}
}

func ListEngagementMembers(c *gin.Context) {
	engagementID, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid engagement ID"})
		return
	}

	users, err := queryUsers(
		`JOIN engagement_members m ON m.user_id = users.id
		 WHERE m.engagement_id = ? ORDER BY users.display_name`,
		engagementID,
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusOK, users)
}

func SetEngagementMembers(c *gin.Context) {
	engagementID, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid engagement ID"})
		return
	}

	var input struct {
		UserIDs []int `json:"user_ids"`
	}
	if err := c.ShouldBindJSON(&input); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	db.Exec("DELETE FROM engagement_members WHERE engagement_id = ?", engagementID)
	for _, uid := range input.UserIDs {
		db.Exec(
			"INSERT OR IGNORE INTO engagement_members (engagement_id, user_id) SELECT ?, id FROM users WHERE id = ?",
			engagementID, uid,
		)
	}

	ListEngagementMembers(c)
}

func ListTimelineTasks(c *gin.Context) {
	engagementID, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid engagement ID"})
		return
	}

	tasks, err := loadScheduleTasks(engagementID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusOK, tasks)
}

type taskInput struct {
	Title       string `json:"title"`
	Description string `json:"description"`
	Phase       string `json:"phase"`
	StartDate   string `json:"start_date"`
	EndDate     string `json:"end_date"`
	Status      string `json:"status"`
	AssigneeIDs []int  `json:"assignee_ids"`
}

func CreateTimelineTask(c *gin.Context) {
	engagementID, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid engagement ID"})
		return
	}

	var exists bool
	db.QueryRow("SELECT EXISTS(SELECT 1 FROM engagements WHERE id = ?)", engagementID).Scan(&exists)
	if !exists {
		c.JSON(http.StatusNotFound, gin.H{"error": "Engagement not found"})
		return
	}

	var input taskInput
	if err := c.ShouldBindJSON(&input); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	input.Title = strings.TrimSpace(input.Title)
	if input.Title == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Title is required"})
		return
	}

	start, end, ok := normalizeDates(input.StartDate, input.EndDate)
	if !ok {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid dates: use YYYY-MM-DD and ensure the end is not before the start"})
		return
	}

	status := input.Status
	if !taskStatuses[status] {
		status = "planned"
	}

	var nextIndex int
	db.QueryRow("SELECT COALESCE(MAX(sort_index), -1) + 1 FROM timeline_tasks WHERE engagement_id = ?", engagementID).Scan(&nextIndex)

	now := time.Now()
	res, err := db.Exec(
		`INSERT INTO timeline_tasks (engagement_id, title, description, phase, start_date, end_date, status, sort_index, created_at, updated_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		engagementID, input.Title, input.Description, strings.TrimSpace(input.Phase), start, end, status, nextIndex, now, now,
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	id, _ := res.LastInsertId()
	replaceAssignees(int(id), input.AssigneeIDs)

	c.JSON(http.StatusCreated, TimelineTask{
		ID:           int(id),
		EngagementID: engagementID,
		Title:        input.Title,
		Description:  input.Description,
		Phase:        strings.TrimSpace(input.Phase),
		StartDate:    start,
		EndDate:      end,
		Status:       status,
		SortIndex:    nextIndex,
		CreatedAt:    now,
		UpdatedAt:    now,
		Assignees:    assigneesFor(int(id)),
	})
}

func assigneesFor(taskID int) []User {
	users, err := queryUsers(
		`JOIN timeline_task_assignees a ON a.user_id = users.id
		 WHERE a.task_id = ? ORDER BY users.display_name`,
		taskID,
	)
	if err != nil || users == nil {
		return []User{}
	}
	return users
}

func UpdateTimelineTask(c *gin.Context) {
	taskID, err := strconv.Atoi(c.Param("taskId"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid task ID"})
		return
	}

	var input taskInput
	if err := c.ShouldBindJSON(&input); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	input.Title = strings.TrimSpace(input.Title)
	if input.Title == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Title is required"})
		return
	}

	start, end, ok := normalizeDates(input.StartDate, input.EndDate)
	if !ok {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid dates: use YYYY-MM-DD and ensure the end is not before the start"})
		return
	}

	status := input.Status
	if !taskStatuses[status] {
		status = "planned"
	}

	res, err := db.Exec(
		`UPDATE timeline_tasks SET title = ?, description = ?, phase = ?, start_date = ?, end_date = ?, status = ?, updated_at = ?
		 WHERE id = ?`,
		input.Title, input.Description, strings.TrimSpace(input.Phase), start, end, status, time.Now(), taskID,
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	if affected, _ := res.RowsAffected(); affected == 0 {
		c.JSON(http.StatusNotFound, gin.H{"error": "Task not found"})
		return
	}

	replaceAssignees(taskID, input.AssigneeIDs)
	c.Status(http.StatusNoContent)
}

func DeleteTimelineTask(c *gin.Context) {
	taskID, err := strconv.Atoi(c.Param("taskId"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid task ID"})
		return
	}

	res, err := db.Exec("DELETE FROM timeline_tasks WHERE id = ?", taskID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	if affected, _ := res.RowsAffected(); affected == 0 {
		c.JSON(http.StatusNotFound, gin.H{"error": "Task not found"})
		return
	}
	c.Status(http.StatusNoContent)
}

func ReorderTimelineTasks(c *gin.Context) {
	engagementID, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid engagement ID"})
		return
	}

	var input struct {
		OrderedIDs []int `json:"ordered_ids"`
	}
	if err := c.ShouldBindJSON(&input); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	for i, id := range input.OrderedIDs {
		db.Exec(
			"UPDATE timeline_tasks SET sort_index = ? WHERE id = ? AND engagement_id = ?",
			i, id, engagementID,
		)
	}
	c.Status(http.StatusNoContent)
}
