package main

import (
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

var dataDir string

func SetDataDir(dir string) {
	dataDir = dir
}

func evidenceDir(findingID int) string {
	return filepath.Join(dataDir, "evidence", fmt.Sprintf("%d", findingID))
}

func removeEvidenceFile(findingID int, filename string) {
	path := filepath.Join(evidenceDir(findingID), filename)
	os.Remove(path)
}

const maxFileSize = 50 << 20 // 50 MB per file

func UploadEvidence(c *gin.Context) {
	findingID, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid finding ID"})
		return
	}

	var exists bool
	db.QueryRow("SELECT EXISTS(SELECT 1 FROM findings WHERE id = ?)", findingID).Scan(&exists)
	if !exists {
		c.JSON(http.StatusNotFound, gin.H{"error": "Finding not found"})
		return
	}

	form, err := c.MultipartForm()
	if err != nil {
		if err.Error() == "http: request body too large" {
			c.JSON(http.StatusRequestEntityTooLarge, gin.H{"error": "Upload exceeds maximum size of 50 MB"})
		} else {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid form data: " + err.Error()})
		}
		return
	}

	files := form.File["files"]
	if len(files) == 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "No files provided"})
		return
	}

	dir := evidenceDir(findingID)
	if err := os.MkdirAll(dir, 0755); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to create evidence directory"})
		return
	}

	var uploaded []Evidence
	var errors []gin.H
	for _, file := range files {
		if file.Size > maxFileSize {
			errors = append(errors, gin.H{"file": file.Filename, "error": fmt.Sprintf("exceeds max size of %d MB", maxFileSize>>20)})
			continue
		}

		ext := filepath.Ext(file.Filename)
		storedName := uuid.New().String() + ext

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
			"INSERT INTO evidence (finding_id, filename, original_name, mime_type, size_bytes, uploaded_at) VALUES (?, ?, ?, ?, ?, ?)",
			findingID, storedName, file.Filename, mimeType, file.Size, now,
		)
		if err != nil {
			os.Remove(dst)
			errors = append(errors, gin.H{"file": file.Filename, "error": "database error"})
			continue
		}

		id, _ := result.LastInsertId()
		uploaded = append(uploaded, Evidence{
			ID:           int(id),
			FindingID:    findingID,
			Filename:     storedName,
			OriginalName: file.Filename,
			MimeType:     mimeType,
			SizeBytes:    file.Size,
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

func DownloadEvidence(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid ID"})
		return
	}

	var ev Evidence
	err = db.QueryRow(
		"SELECT id, finding_id, filename, original_name, mime_type, size_bytes FROM evidence WHERE id = ?", id,
	).Scan(&ev.ID, &ev.FindingID, &ev.Filename, &ev.OriginalName, &ev.MimeType, &ev.SizeBytes)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Evidence not found"})
		return
	}

	path := filepath.Join(evidenceDir(ev.FindingID), ev.Filename)
	if _, err := os.Stat(path); os.IsNotExist(err) {
		c.JSON(http.StatusNotFound, gin.H{"error": "File not found on disk"})
		return
	}

	c.Header("Content-Disposition", fmt.Sprintf("attachment; filename=%q", ev.OriginalName))
	c.File(path)
}

func DeleteEvidence(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid ID"})
		return
	}

	var ev Evidence
	err = db.QueryRow(
		"SELECT id, finding_id, filename FROM evidence WHERE id = ?", id,
	).Scan(&ev.ID, &ev.FindingID, &ev.Filename)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Evidence not found"})
		return
	}

	removeEvidenceFile(ev.FindingID, ev.Filename)

	db.Exec("DELETE FROM evidence WHERE id = ?", id)
	c.Status(http.StatusNoContent)
}
