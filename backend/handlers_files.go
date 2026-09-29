package main

import (
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

// Engagement files are arbitrary artifacts that belong to the engagement as a
// whole rather than to a finding or note: raw tool output, scan exports,
// wordlists, loot. They are stored as-is and never parsed.

const maxEngagementFileSize = 1 << 30 // 1 GB per file

func engagementFilesDir(engagementID int) string {
	return filepath.Join(dataDir, "files", fmt.Sprintf("%d", engagementID))
}

func removeEngagementFiles(engagementID int) {
	os.RemoveAll(engagementFilesDir(engagementID))
}

const engagementFileColumns = `id, engagement_id, filename, original_name, mime_type, size_bytes,
	category, description, uploaded_by, uploaded_at`

func scanEngagementFile(scanner interface{ Scan(...any) error }) (EngagementFile, error) {
	var f EngagementFile
	err := scanner.Scan(&f.ID, &f.EngagementID, &f.Filename, &f.OriginalName, &f.MimeType, &f.SizeBytes,
		&f.Category, &f.Description, &f.UploadedBy, &f.UploadedAt)
	return f, err
}

func ListEngagementFiles(c *gin.Context) {
	engagementID, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid engagement ID"})
		return
	}

	rows, err := db.Query(
		"SELECT "+engagementFileColumns+" FROM engagement_files WHERE engagement_id = ? ORDER BY uploaded_at DESC, id DESC",
		engagementID,
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()

	files := []EngagementFile{}
	for rows.Next() {
		f, err := scanEngagementFile(rows)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		files = append(files, f)
	}
	c.JSON(http.StatusOK, files)
}

func UploadEngagementFiles(c *gin.Context) {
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

	form, err := c.MultipartForm()
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid form data: " + err.Error()})
		return
	}

	files := form.File["files"]
	if len(files) == 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "No files provided"})
		return
	}

	// Category and description apply to every file in the batch.
	category := strings.TrimSpace(c.PostForm("category"))
	description := strings.TrimSpace(c.PostForm("description"))

	uploader := ""
	if user, ok := CurrentUser(c); ok {
		uploader = user.DisplayName
		if uploader == "" {
			uploader = user.Username
		}
	}

	dir := engagementFilesDir(engagementID)
	if err := os.MkdirAll(dir, 0755); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to create files directory"})
		return
	}

	var uploaded []EngagementFile
	var errors []gin.H
	for _, file := range files {
		if file.Size > maxEngagementFileSize {
			errors = append(errors, gin.H{"file": file.Filename, "error": fmt.Sprintf("exceeds max size of %d GB", maxEngagementFileSize>>30)})
			continue
		}

		storedName := uuid.New().String() + filepath.Ext(file.Filename)
		dst := filepath.Join(dir, storedName)

		src, err := file.Open()
		if err != nil {
			errors = append(errors, gin.H{"file": file.Filename, "error": "failed to read file"})
			continue
		}
		out, err := os.Create(dst)
		if err != nil {
			src.Close()
			errors = append(errors, gin.H{"file": file.Filename, "error": "failed to save file"})
			continue
		}
		_, err = io.Copy(out, src)
		src.Close()
		out.Close()
		if err != nil {
			os.Remove(dst)
			errors = append(errors, gin.H{"file": file.Filename, "error": "failed to write file"})
			continue
		}

		mimeType := file.Header.Get("Content-Type")
		now := time.Now()
		result, err := db.Exec(
			`INSERT INTO engagement_files
			 (engagement_id, filename, original_name, mime_type, size_bytes, category, description, uploaded_by, uploaded_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			engagementID, storedName, file.Filename, mimeType, file.Size, category, description, uploader, now,
		)
		if err != nil {
			os.Remove(dst)
			errors = append(errors, gin.H{"file": file.Filename, "error": "database error"})
			continue
		}

		id, _ := result.LastInsertId()
		uploaded = append(uploaded, EngagementFile{
			ID:           int(id),
			EngagementID: engagementID,
			Filename:     storedName,
			OriginalName: file.Filename,
			MimeType:     mimeType,
			SizeBytes:    file.Size,
			Category:     category,
			Description:  description,
			UploadedBy:   uploader,
			UploadedAt:   now,
		})
	}

	resp := gin.H{"uploaded": uploaded}
	if len(errors) > 0 {
		resp["errors"] = errors
	}
	if len(uploaded) == 0 && len(errors) > 0 {
		c.JSON(http.StatusBadRequest, resp)
		return
	}
	c.JSON(http.StatusCreated, resp)
}

func UpdateEngagementFile(c *gin.Context) {
	engagementID, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid engagement ID"})
		return
	}
	fileID, err := strconv.Atoi(c.Param("fileId"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid file ID"})
		return
	}

	var input struct {
		Category    string `json:"category"`
		Description string `json:"description"`
	}
	if err := c.ShouldBindJSON(&input); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	res, err := db.Exec(
		"UPDATE engagement_files SET category = ?, description = ? WHERE id = ? AND engagement_id = ?",
		strings.TrimSpace(input.Category), strings.TrimSpace(input.Description), fileID, engagementID,
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	if n, _ := res.RowsAffected(); n == 0 {
		c.JSON(http.StatusNotFound, gin.H{"error": "File not found"})
		return
	}

	f, err := scanEngagementFile(db.QueryRow("SELECT "+engagementFileColumns+" FROM engagement_files WHERE id = ?", fileID))
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusOK, f)
}

func DownloadEngagementFile(c *gin.Context) {
	engagementID, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid engagement ID"})
		return
	}
	fileID, err := strconv.Atoi(c.Param("fileId"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid file ID"})
		return
	}

	var storedName, originalName string
	err = db.QueryRow(
		"SELECT filename, original_name FROM engagement_files WHERE id = ? AND engagement_id = ?",
		fileID, engagementID,
	).Scan(&storedName, &originalName)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "File not found"})
		return
	}

	path := filepath.Join(engagementFilesDir(engagementID), storedName)
	if _, err := os.Stat(path); os.IsNotExist(err) {
		c.JSON(http.StatusNotFound, gin.H{"error": "File not found on disk"})
		return
	}

	// Always an attachment: these are untrusted tool outputs, and an uploaded
	// .html must never render same-origin with the panel.
	c.Header("Content-Disposition", fmt.Sprintf("attachment; filename=%q", originalName))
	c.Header("X-Content-Type-Options", "nosniff")
	c.File(path)
}

func DeleteEngagementFile(c *gin.Context) {
	engagementID, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid engagement ID"})
		return
	}
	fileID, err := strconv.Atoi(c.Param("fileId"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid file ID"})
		return
	}

	var storedName string
	err = db.QueryRow(
		"SELECT filename FROM engagement_files WHERE id = ? AND engagement_id = ?",
		fileID, engagementID,
	).Scan(&storedName)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "File not found"})
		return
	}

	os.Remove(filepath.Join(engagementFilesDir(engagementID), storedName))
	db.Exec("DELETE FROM engagement_files WHERE id = ?", fileID)
	c.Status(http.StatusNoContent)
}
