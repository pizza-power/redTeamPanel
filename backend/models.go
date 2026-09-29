package main

import "time"

type Engagement struct {
	ID           int       `json:"id"`
	Name         string    `json:"name"`
	Description  string    `json:"description"`
	StartDate    string    `json:"start_date"`
	EndDate      string    `json:"end_date"`
	CreatedAt    time.Time `json:"created_at"`
	UpdatedAt    time.Time `json:"updated_at"`
	FindingCount int       `json:"finding_count,omitempty"`
}

// ScheduleDocument is the import/export shape for an engagement's schedule.
// Other tools (and other AIs) produce this JSON; see docs/schedule-json.md.
type ScheduleDocument struct {
	Format       string             `json:"format"`
	Version      int                `json:"version"`
	Name         string             `json:"name,omitempty"`
	StartDate    string             `json:"start_date,omitempty"`
	EndDate      string             `json:"end_date,omitempty"`
	DurationDays *int               `json:"duration_days,omitempty"`
	Tasks        []ScheduleTaskJSON `json:"tasks"`
}

type ScheduleTaskJSON struct {
	Title        string   `json:"title"`
	Description  string   `json:"description,omitempty"`
	Phase        string   `json:"phase,omitempty"`
	StartDate    string   `json:"start_date,omitempty"`
	EndDate      string   `json:"end_date,omitempty"`
	StartOffset  *int     `json:"start_offset,omitempty"`
	EndOffset    *int     `json:"end_offset,omitempty"`
	DurationDays *int     `json:"duration_days,omitempty"`
	Status       string   `json:"status,omitempty"`
	Assignees    []string `json:"assignees,omitempty"`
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

type EngagementFile struct {
	ID           int       `json:"id"`
	EngagementID int       `json:"engagement_id"`
	Filename     string    `json:"filename"`
	OriginalName string    `json:"original_name"`
	MimeType     string    `json:"mime_type"`
	SizeBytes    int64     `json:"size_bytes"`
	Category     string    `json:"category"`
	Description  string    `json:"description"`
	UploadedBy   string    `json:"uploaded_by"`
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

type User struct {
	ID          int       `json:"id"`
	Username    string    `json:"username"`
	DisplayName string    `json:"display_name"`
	Role        string    `json:"role"`
	Initials    string    `json:"initials"`
	Color       string    `json:"color"`
	Active      bool      `json:"active"`
	CreatedAt   time.Time `json:"created_at"`
	UpdatedAt   time.Time `json:"updated_at"`
}

type TimelineTask struct {
	ID           int       `json:"id"`
	EngagementID int       `json:"engagement_id"`
	Title        string    `json:"title"`
	Description  string    `json:"description"`
	Phase        string    `json:"phase"`
	StartDate    string    `json:"start_date"`
	EndDate      string    `json:"end_date"`
	Status       string    `json:"status"`
	SortIndex    int       `json:"sort_index"`
	CreatedAt    time.Time `json:"created_at"`
	UpdatedAt    time.Time `json:"updated_at"`
	Assignees    []User    `json:"assignees"`
}

type NmapScan struct {
	ID             int       `json:"id"`
	EngagementID   int       `json:"engagement_id"`
	OriginalName   string    `json:"original_name"`
	Args           string    `json:"args"`
	Scanner        string    `json:"scanner"`
	ScannerVersion string    `json:"scanner_version"`
	Started        string    `json:"started"`
	Finished       string    `json:"finished"`
	Elapsed        float64   `json:"elapsed"`
	HostsUp        int       `json:"hosts_up"`
	HostsTotal     int       `json:"hosts_total"`
	PortCount      int       `json:"port_count"`
	SizeBytes      int64     `json:"size_bytes"`
	UploadedBy     string    `json:"uploaded_by"`
	UploadedAt     time.Time `json:"uploaded_at"`
}

type NmapImportJob struct {
	ID           int       `json:"id"`
	EngagementID int       `json:"engagement_id"`
	ScanID       int       `json:"scan_id"`
	OriginalName string    `json:"original_name"`
	Status       string    `json:"status"`
	Error        string    `json:"error"`
	BytesTotal   int64     `json:"bytes_total"`
	BytesRead    int64     `json:"bytes_read"`
	HostsDone    int       `json:"hosts_done"`
	PortsDone    int       `json:"ports_done"`
	CreatedAt    time.Time `json:"created_at"`
}

// NmapHostRow is the host-level view: one row per scanned host, with the port
// counts precomputed at import time so the list never aggregates at read time.
type NmapHostRow struct {
	ID         int    `json:"id"`
	ScanID     int    `json:"scan_id"`
	ScanName   string `json:"scan_name"`
	IP         string `json:"ip"`
	Hostname   string `json:"hostname"`
	MAC        string `json:"mac"`
	MACVendor  string `json:"mac_vendor"`
	Status     string `json:"status"`
	OSName     string `json:"os_name"`
	OSAccuracy int    `json:"os_accuracy"`
	OSFamily   string `json:"os_family"`
	OSDevice   string `json:"os_device"`
	OpenPorts  int    `json:"open_ports"`
	TotalPorts int    `json:"total_ports"`
	Distance   int    `json:"distance"`
	LastBoot   string `json:"last_boot"`
}

// NmapPortRow is one port joined onto its host: the shape the data table
// filters, sorts and exports.
type NmapPortRow struct {
	ID           int    `json:"id"`
	ScanID       int    `json:"scan_id"`
	ScanName     string `json:"scan_name"`
	HostID       int    `json:"host_id"`
	IP           string `json:"ip"`
	Hostname     string `json:"hostname"`
	MAC          string `json:"mac"`
	MACVendor    string `json:"mac_vendor"`
	OSName       string `json:"os_name"`
	OSAccuracy   int    `json:"os_accuracy"`
	Protocol     string `json:"protocol"`
	Port         int    `json:"port"`
	State        string `json:"state"`
	Reason       string `json:"reason"`
	Service      string `json:"service"`
	Product      string `json:"product"`
	Version      string `json:"version"`
	ExtraInfo    string `json:"extrainfo"`
	Tunnel       string `json:"tunnel"`
	OSType       string `json:"ostype"`
	Method       string `json:"method"`
	Confidence   int    `json:"confidence"`
	CPE          string `json:"cpe"`
	Scripts      string `json:"scripts"`
	ScriptOutput string `json:"script_output"`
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
