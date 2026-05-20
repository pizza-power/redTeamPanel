package main

import "time"

type Engagement struct {
	ID           int       `json:"id"`
	Name         string    `json:"name"`
	Description  string    `json:"description"`
	CreatedAt    time.Time `json:"created_at"`
	UpdatedAt    time.Time `json:"updated_at"`
	FindingCount int       `json:"finding_count,omitempty"`
}

type Finding struct {
	ID           int        `json:"id"`
	EngagementID int        `json:"engagement_id"`
	Title        string     `json:"title"`
	Date         string     `json:"date"`
	Type         string     `json:"type"`
	Severity     string     `json:"severity"`
	Status       string     `json:"status"`
	Notes        string     `json:"notes"`
	Location     string     `json:"location"`
	Validated    bool       `json:"validated"`
	Ticketed     bool       `json:"ticketed"`
	TicketRef    string     `json:"ticket_ref"`
	CreatedAt    time.Time  `json:"created_at"`
	UpdatedAt    time.Time  `json:"updated_at"`
	Evidence     []Evidence `json:"evidence,omitempty"`
}

type Evidence struct {
	ID           int       `json:"id"`
	FindingID    int       `json:"finding_id"`
	Filename     string    `json:"filename"`
	OriginalName string    `json:"original_name"`
	MimeType     string    `json:"mime_type"`
	SizeBytes    int64     `json:"size_bytes"`
	UploadedAt   time.Time `json:"uploaded_at"`
}

type EngagementNote struct {
	ID             int              `json:"id"`
	EngagementID   int              `json:"engagement_id"`
	Title          string           `json:"title"`
	Content        string           `json:"content"`
	ShowInTimeline bool             `json:"show_in_timeline"`
	CreatedAt      time.Time        `json:"created_at"`
	UpdatedAt      time.Time        `json:"updated_at"`
	Attachments    []NoteAttachment `json:"attachments,omitempty"`
}

type TestPlan struct {
	ID           int       `json:"id"`
	EngagementID int       `json:"engagement_id"`
	Content      string    `json:"content"`
	UpdatedAt    time.Time `json:"updated_at"`
}

type NoteAttachment struct {
	ID           int       `json:"id"`
	NoteID       int       `json:"note_id"`
	Filename     string    `json:"filename"`
	OriginalName string    `json:"original_name"`
	MimeType     string    `json:"mime_type"`
	SizeBytes    int64     `json:"size_bytes"`
	UploadedAt   time.Time `json:"uploaded_at"`
}

type FindingTemplate struct {
	ID       string `json:"id"`
	Title    string `json:"title"`
	Type     string `json:"type"`
	Severity string `json:"severity"`
	Notes    string `json:"notes"`
}

type LoginRequest struct {
	Username string `json:"username" binding:"required"`
	Password string `json:"password" binding:"required"`
}

type PaginatedResponse struct {
	Data       interface{} `json:"data"`
	Total      int         `json:"total"`
	Page       int         `json:"page"`
	Limit      int         `json:"limit"`
	TotalPages int         `json:"total_pages"`
}
