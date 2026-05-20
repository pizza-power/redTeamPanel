package main

import (
	"database/sql"
	"net/http"
	"strconv"
	"time"

	"github.com/gin-gonic/gin"
)

func GetTestPlan(c *gin.Context) {
	engagementID, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid engagement ID"})
		return
	}

	var tp TestPlan
	err = db.QueryRow(
		"SELECT id, engagement_id, content, updated_at FROM test_plans WHERE engagement_id = ?",
		engagementID,
	).Scan(&tp.ID, &tp.EngagementID, &tp.Content, &tp.UpdatedAt)

	if err == sql.ErrNoRows {
		c.JSON(http.StatusOK, TestPlan{EngagementID: engagementID})
		return
	}
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusOK, tp)
}

func UpdateTestPlan(c *gin.Context) {
	engagementID, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid engagement ID"})
		return
	}

	var input struct {
		Content string `json:"content"`
	}
	if err := c.ShouldBindJSON(&input); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	now := time.Now()
	res, err := db.Exec(
		"UPDATE test_plans SET content = ?, updated_at = ? WHERE engagement_id = ?",
		input.Content, now, engagementID,
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	rows, _ := res.RowsAffected()
	if rows == 0 {
		_, err = db.Exec(
			"INSERT INTO test_plans (engagement_id, content, updated_at) VALUES (?, ?, ?)",
			engagementID, input.Content, now,
		)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
	}

	c.JSON(http.StatusOK, gin.H{"message": "Saved"})
}
