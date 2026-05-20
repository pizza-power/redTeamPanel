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

func noteAttachmentDir(noteID int) string {
	return filepath.Join(dataDir, "note_attachments", fmt.Sprintf("%d", noteID))
}

func removeNoteAttachmentFile(noteID int, filename string) {
	p := filepath.Join(noteAttachmentDir(noteID), filename)
	os.Remove(p)
}

func loadAttachmentsForNote(noteID int) []NoteAttachment {
	rows, err := db.Query(
		"SELECT id, note_id, filename, original_name, mime_type, size_bytes, uploaded_at FROM note_attachments WHERE note_id = ?",
		noteID,
	)
	if err != nil {
		return []NoteAttachment{}
	}
	defer rows.Close()

	attachments := []NoteAttachment{}
	for rows.Next() {
		var a NoteAttachment
		rows.Scan(&a.ID, &a.NoteID, &a.Filename, &a.OriginalName, &a.MimeType, &a.SizeBytes, &a.UploadedAt)
		attachments = append(attachments, a)
	}
	return attachments
}

func ListEngagementNotes(c *gin.Context) {
	engagementID, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid engagement ID"})
		return
	}

	rows, err := db.Query(
		"SELECT id, engagement_id, title, content, show_in_timeline, created_at, updated_at FROM engagement_notes WHERE engagement_id = ? ORDER BY created_at DESC",
		engagementID,
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()

	notes := []EngagementNote{}
	for rows.Next() {
		var n EngagementNote
		if err := rows.Scan(&n.ID, &n.EngagementID, &n.Title, &n.Content, &n.ShowInTimeline, &n.CreatedAt, &n.UpdatedAt); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		n.Attachments = loadAttachmentsForNote(n.ID)
		notes = append(notes, n)
	}

	c.JSON(http.StatusOK, notes)
}

func CreateEngagementNote(c *gin.Context) {
	engagementID, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid engagement ID"})
		return
	}

	var input struct {
		Title          string `json:"title"`
		Content        string `json:"content"`
		ShowInTimeline *bool  `json:"show_in_timeline"`
	}
	if err := c.ShouldBindJSON(&input); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	showInTimeline := true
	if input.ShowInTimeline != nil {
		showInTimeline = *input.ShowInTimeline
	}

	now := time.Now()
	result, err := db.Exec(
		"INSERT INTO engagement_notes (engagement_id, title, content, show_in_timeline, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
		engagementID, input.Title, input.Content, showInTimeline, now, now,
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	id, _ := result.LastInsertId()
	c.JSON(http.StatusCreated, EngagementNote{
		ID:             int(id),
		EngagementID:   engagementID,
		Title:          input.Title,
		Content:        input.Content,
		ShowInTimeline: showInTimeline,
		CreatedAt:      now,
		UpdatedAt:      now,
		Attachments:    []NoteAttachment{},
	})
}

func UpdateEngagementNote(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("noteId"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid note ID"})
		return
	}

	var input struct {
		Title          string `json:"title"`
		Content        string `json:"content"`
		ShowInTimeline *bool  `json:"show_in_timeline"`
	}
	if err := c.ShouldBindJSON(&input); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	showInTimeline := true
	if input.ShowInTimeline != nil {
		showInTimeline = *input.ShowInTimeline
	}

	now := time.Now()
	res, err := db.Exec(
		"UPDATE engagement_notes SET title = ?, content = ?, show_in_timeline = ?, updated_at = ? WHERE id = ?",
		input.Title, input.Content, showInTimeline, now, id,
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	rows, _ := res.RowsAffected()
	if rows == 0 {
		c.JSON(http.StatusNotFound, gin.H{"error": "Note not found"})
		return
	}

	c.JSON(http.StatusOK, gin.H{"message": "Updated"})
}

func DeleteEngagementNote(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("noteId"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid note ID"})
		return
	}

	aRows, err := db.Query("SELECT filename FROM note_attachments WHERE note_id = ?", id)
	if err == nil {
		defer aRows.Close()
		for aRows.Next() {
			var fn string
			aRows.Scan(&fn)
			removeNoteAttachmentFile(id, fn)
		}
	}

	_, err = db.Exec("DELETE FROM engagement_notes WHERE id = ?", id)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.Status(http.StatusNoContent)
}

func UploadNoteAttachment(c *gin.Context) {
	noteID, err := strconv.Atoi(c.Param("noteId"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid note ID"})
		return
	}

	var exists bool
	db.QueryRow("SELECT EXISTS(SELECT 1 FROM engagement_notes WHERE id = ?)", noteID).Scan(&exists)
	if !exists {
		c.JSON(http.StatusNotFound, gin.H{"error": "Note not found"})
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

	dir := noteAttachmentDir(noteID)
	if err := os.MkdirAll(dir, 0755); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to create attachment directory"})
		return
	}

	var uploaded []NoteAttachment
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
			"INSERT INTO note_attachments (note_id, filename, original_name, mime_type, size_bytes, uploaded_at) VALUES (?, ?, ?, ?, ?, ?)",
			noteID, storedName, file.Filename, mimeType, file.Size, now,
		)
		if err != nil {
			os.Remove(dst)
			errors = append(errors, gin.H{"file": file.Filename, "error": "database error"})
			continue
		}

		id, _ := result.LastInsertId()
		uploaded = append(uploaded, NoteAttachment{
			ID:           int(id),
			NoteID:       noteID,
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

func DownloadNoteAttachment(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("attachmentId"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid ID"})
		return
	}

	var a NoteAttachment
	err = db.QueryRow(
		"SELECT id, note_id, filename, original_name, mime_type, size_bytes FROM note_attachments WHERE id = ?", id,
	).Scan(&a.ID, &a.NoteID, &a.Filename, &a.OriginalName, &a.MimeType, &a.SizeBytes)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Attachment not found"})
		return
	}

	path := filepath.Join(noteAttachmentDir(a.NoteID), a.Filename)
	if _, err := os.Stat(path); os.IsNotExist(err) {
		c.JSON(http.StatusNotFound, gin.H{"error": "File not found on disk"})
		return
	}

	c.Header("Content-Disposition", fmt.Sprintf("attachment; filename=%q", a.OriginalName))
	c.File(path)
}

func DeleteNoteAttachment(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("attachmentId"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid ID"})
		return
	}

	var a NoteAttachment
	err = db.QueryRow(
		"SELECT id, note_id, filename FROM note_attachments WHERE id = ?", id,
	).Scan(&a.ID, &a.NoteID, &a.Filename)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Attachment not found"})
		return
	}

	removeNoteAttachmentFile(a.NoteID, a.Filename)
	db.Exec("DELETE FROM note_attachments WHERE id = ?", id)
	c.Status(http.StatusNoContent)
}
